// Reutilizado de scarlosamafreire-lang/beauty-shop@419e533 (server/sri-signer.mjs) tras revisión para AHP-002.
// Cambios: ninguno en la lógica; rutas de importación ajustadas. Ver docs/auditoria-reutilizacion.md.
// XAdES-BES signature of the SRI's electronic documents (server only; never shipped to the browser).
//
// What the SRI requires (Ficha técnica, esquema offline, v2.34, §6; docs/facturacion/fuentes-oficiales.md):
//   XAdES-BES (ETSI TS 101 903 v1.3.2), enveloped, inclusive C14N 1.0, RSA-SHA1, SHA-1 digests, RSA key of 2048 bits,
//   certificate in a PKCS#12 (.p12) file, ds:KeyInfo with the certificate and itself signed.
//   SHA-1 is what the SRI's specification states; the evaluation and the option to move to SHA-256 when the SRI
//   accepts it are in docs/facturacion/firma-y-seguridad.md. Keys below 2048 bits are refused.
//
// Where the certificate lives: ONLY in the server's secrets (SRI_P12_B64 and SRI_P12_PASSWORD as Worker secrets, or the
// environment of the Node server). It is never written to the database, the repository, the logs or a response.
// The .p12 is read with node-forge (PKCS#12 parsing only) and the signature is made with WebCrypto.
import forge from 'node-forge';

const DS = 'http://www.w3.org/2000/09/xmldsig#';
const ETSI = 'http://uri.etsi.org/01903/v1.3.2#';
const NS = `xmlns:ds="${DS}" xmlns:etsi="${ETSI}"`;
const ALGORITHMS = {
  'rsa-sha1': { sig: `${DS}rsa-sha1`, digest: `${DS}sha1`, hash: 'SHA-1' },
  'rsa-sha256': { sig: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256', digest: 'http://www.w3.org/2001/04/xmlenc#sha256', hash: 'SHA-256' },
};
export const DEFAULT_ALGORITHM = 'rsa-sha1'; // the SRI's ficha técnica v2.34 §6.8
export const MIN_KEY_BITS = 2048;

const enc = new TextEncoder();
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const fromBinary = (bin) => Uint8Array.from(bin, (c) => c.charCodeAt(0));
const digestB64 = async (hash, data) => b64(new Uint8Array(await crypto.subtle.digest(hash, typeof data === 'string' ? enc.encode(data) : data)));
const hexToBytes = (hex) => { const h = hex.length % 2 ? `0${hex}` : hex; return Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16)); };
const stripZeros = (bytes) => { let i = 0; while (i < bytes.length - 1 && bytes[i] === 0) i++; return bytes.subarray(i); };

/** RFC 2253 / RFC 4514 distinguished name, most specific first, as the SRI's sample shows (CN=…,O=…,C=EC). */
export function rfc2253(attributes) {
  const esc = (v) => String(v).replace(/[\\,+"<>;=]/g, (c) => `\\${c}`).replace(/^([ #])/, '\\$1').replace(/ $/, '\\ ');
  const name = (a) => ({ emailAddress: 'E', serialName: 'SERIALNUMBER' })[a.name] ?? a.shortName ?? a.type;
  return [...attributes].reverse().map((a) => `${name(a)}=${esc(a.value)}`).join(',');
}

/**
 * Reads a PKCS#12 file: the signing key, its certificate and the facts the panel shows. Throws a message without the
 * password or any key material.
 * @param {string} p12Base64
 * @param {string} password
 */
export function readP12(p12Base64, password) {
  let p12;
  try {
    const asn1 = forge.asn1.fromDer(forge.util.decode64(String(p12Base64).replace(/\s+/g, '')));
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, true, String(password));
  } catch { throw new Error('No se pudo abrir el certificado: el archivo .p12 no es válido o la contraseña no corresponde.'); }
  const keys = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
  ].map((b) => b.key).filter(Boolean);
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? []).map((b) => b.cert).filter(Boolean);
  const pairs = [];
  for (const key of keys) {
    if (!key.n) continue; // only RSA keys
    for (const cert of certs) {
      if (cert.publicKey?.n && cert.publicKey.n.equals(key.n) && cert.publicKey.e.equals(key.e)) pairs.push({ key, cert });
    }
  }
  if (!pairs.length) throw new Error('El .p12 no contiene una clave RSA con su certificado.');
  // prefer the end-entity certificate usable for signing (digitalSignature / nonRepudiation), not a CA
  const score = ({ cert }) => {
    const bc = cert.getExtension('basicConstraints'), ku = cert.getExtension('keyUsage');
    return (bc?.cA ? -10 : 0) + (ku?.digitalSignature ? 2 : 0) + (ku?.nonRepudiation ? 1 : 0);
  };
  pairs.sort((a, b) => score(b) - score(a));
  const { key, cert } = pairs[0];
  const bits = key.n.bitLength();
  const certDer = fromBinary(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes());
  const pkcs8 = fromBinary(forge.asn1.toDer(forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(key))).getBytes());
  const subject = rfc2253(cert.subject.attributes), issuer = rfc2253(cert.issuer.attributes);
  return {
    pkcs8, certDer, bits,
    info: {
      subject, issuer, serial: BigInt(`0x${cert.serialNumber}`).toString(10),
      validFrom: cert.validity.notBefore.toISOString(), validTo: cert.validity.notAfter.toISOString(),
      selfSigned: subject === issuer, bits,
      modulus: b64(stripZeros(hexToBytes(key.n.toString(16)))), exponent: b64(stripZeros(hexToBytes(key.e.toString(16)))),
    },
  };
}

/** Days until the certificate expires (negative once expired) and its state for the panel and the alerts. */
export function certificateStatus(info, now = new Date(), warnDays = 30) {
  if (!info) return { state: 'sin_certificado', label: 'Sin certificado configurado' };
  const days = Math.floor((Date.parse(info.validTo) - now.getTime()) / 86_400_000);
  if (now.getTime() < Date.parse(info.validFrom)) return { state: 'no_vigente', days, label: 'Aún no vigente' };
  if (days < 0) return { state: 'vencido', days, label: 'Vencido: no se puede firmar' };
  if (days <= warnDays) return { state: 'por_vencer', days, label: `Vence en ${days} días: renovar` };
  return { state: 'vigente', days, label: `Vigente (${days} días)` };
}

const rand = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return String(100000 + (a[0] % 900000)); };
/** Ecuador's time (UTC−5, no daylight saving) as xsd:dateTime. */
export const ecuadorTime = (d = new Date()) => `${new Date(d.getTime() - 5 * 3600_000).toISOString().slice(0, 19)}-05:00`;

/**
 * A signer bound to one certificate. `sign(xml)` takes the canonical unsigned document (src/einvoice/xml.js) and
 * returns it with the XAdES-BES signature as its last child.
 */
export async function createSigner({ p12Base64, password, algorithm = DEFAULT_ALGORITHM, now = () => new Date() }) {
  const alg = ALGORITHMS[algorithm];
  if (!alg) throw new Error(`Algoritmo de firma no admitido: ${algorithm}`);
  const p = readP12(p12Base64, password);
  if (p.bits < MIN_KEY_BITS) throw new Error(`La clave del certificado tiene ${p.bits} bits; el mínimo es ${MIN_KEY_BITS}.`);
  const key = await crypto.subtle.importKey('pkcs8', p.pkcs8, { name: 'RSASSA-PKCS1-v1_5', hash: alg.hash }, false, ['sign']);
  p.pkcs8.fill(0);
  const certB64 = b64(p.certDer);
  const certDigest = await digestB64(alg.hash, p.certDer);
  return {
    info: p.info, algorithm,
    status: (at = now()) => certificateStatus(p.info, at),
    async sign(xml) {
      const st = certificateStatus(p.info, now());
      if (st.state === 'vencido' || st.state === 'no_vigente') throw new Error(`Certificado ${st.label.toLowerCase()}.`);
      const m = /^<([A-Za-z]+) id="comprobante" version="[^"]+">/.exec(xml);
      if (!m || !xml.endsWith(`</${m[1]}>`)) throw new Error('El documento no tiene la forma esperada (raíz con id="comprobante").');
      if (xml.includes('<ds:Signature')) throw new Error('El documento ya está firmado.');
      const id = rand(), sigId = `Signature${id}`, spId = `${sigId}-SignedProperties${rand()}`, certId = `Certificate${rand()}`, refId = `Reference-ID-${rand()}`;
      const docDigest = await digestB64(alg.hash, xml);
      const signedProps = `<etsi:SignedProperties Id="${spId}"><etsi:SignedSignatureProperties><etsi:SigningTime>${ecuadorTime(now())}</etsi:SigningTime><etsi:SigningCertificate><etsi:Cert><etsi:CertDigest><ds:DigestMethod Algorithm="${alg.digest}"></ds:DigestMethod><ds:DigestValue>${certDigest}</ds:DigestValue></etsi:CertDigest><etsi:IssuerSerial><ds:X509IssuerName>${escText(p.info.issuer)}</ds:X509IssuerName><ds:X509SerialNumber>${p.info.serial}</ds:X509SerialNumber></etsi:IssuerSerial></etsi:Cert></etsi:SigningCertificate></etsi:SignedSignatureProperties><etsi:SignedDataObjectProperties><etsi:DataObjectFormat ObjectReference="#${refId}"><etsi:Description>contenido comprobante</etsi:Description><etsi:MimeType>text/xml</etsi:MimeType></etsi:DataObjectFormat></etsi:SignedDataObjectProperties></etsi:SignedProperties>`;
      const keyInfo = `<ds:KeyInfo Id="${certId}"><ds:X509Data><ds:X509Certificate>${certB64}</ds:X509Certificate></ds:X509Data><ds:KeyValue><ds:RSAKeyValue><ds:Modulus>${p.info.modulus}</ds:Modulus><ds:Exponent>${p.info.exponent}</ds:Exponent></ds:RSAKeyValue></ds:KeyValue></ds:KeyInfo>`;
      // inclusive C14N of an element inside ds:Signature renders the two namespaces declared there
      const inScope = (s) => s.replace(/^<([\w:]+)/, `<$1 ${NS}`);
      const spDigest = await digestB64(alg.hash, inScope(signedProps));
      const kiDigest = await digestB64(alg.hash, inScope(keyInfo));
      const signedInfo = `<ds:SignedInfo Id="Signature-SignedInfo${rand()}"><ds:CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></ds:CanonicalizationMethod><ds:SignatureMethod Algorithm="${alg.sig}"></ds:SignatureMethod><ds:Reference Id="SignedPropertiesID${rand()}" Type="http://uri.etsi.org/01903#SignedProperties" URI="#${spId}"><ds:DigestMethod Algorithm="${alg.digest}"></ds:DigestMethod><ds:DigestValue>${spDigest}</ds:DigestValue></ds:Reference><ds:Reference URI="#${certId}"><ds:DigestMethod Algorithm="${alg.digest}"></ds:DigestMethod><ds:DigestValue>${kiDigest}</ds:DigestValue></ds:Reference><ds:Reference Id="${refId}" URI="#comprobante"><ds:Transforms><ds:Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></ds:Transform></ds:Transforms><ds:DigestMethod Algorithm="${alg.digest}"></ds:DigestMethod><ds:DigestValue>${docDigest}</ds:DigestValue></ds:Reference></ds:SignedInfo>`;
      const value = b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(inScope(signedInfo)))));
      const signature = `<ds:Signature ${NS} Id="${sigId}">${signedInfo}<ds:SignatureValue Id="SignatureValue${rand()}">${value}</ds:SignatureValue>${keyInfo}<ds:Object Id="${sigId}-Object${rand()}"><etsi:QualifyingProperties Target="#${sigId}">${signedProps}</etsi:QualifyingProperties></ds:Object></ds:Signature>`;
      return xml.slice(0, -(`</${m[1]}>`.length)) + signature + `</${m[1]}>`;
    },
  };
}

const escText = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Checks a document signed by createSigner (the structure it produces): the document's digest, the digests of the
 * signed properties and of KeyInfo, and the RSA signature with the certificate inside. Detects any change after
 * signing. Returns { ok, reason?, certificate? }. The tests also verify with xmlsec1, an independent implementation.
 */
export async function verifySignedXml(signed) {
  const body = signed.replace(/^<\?xml[^>]*\?>\s*/, '');
  const sm = /<ds:Signature [^>]*>[\s\S]*<\/ds:Signature>/.exec(body);
  if (!sm) return { ok: false, reason: 'sin_firma' };
  const doc = body.slice(0, sm.index) + body.slice(sm.index + sm[0].length);
  const sig = sm[0];
  const pick = (re) => re.exec(sig)?.[0];
  const signedInfo = pick(/<ds:SignedInfo[\s\S]*?<\/ds:SignedInfo>/), keyInfo = pick(/<ds:KeyInfo[\s\S]*?<\/ds:KeyInfo>/), sp = pick(/<etsi:SignedProperties[\s\S]*?<\/etsi:SignedProperties>/);
  if (!signedInfo || !keyInfo || !sp) return { ok: false, reason: 'estructura' };
  const algUri = /SignatureMethod Algorithm="([^"]+)"/.exec(signedInfo)?.[1];
  const alg = Object.values(ALGORITHMS).find((a) => a.sig === algUri);
  if (!alg) return { ok: false, reason: 'algoritmo' };
  const inScope = (s) => s.replace(/^<([\w:]+)/, `<$1 ${NS}`);
  const refs = [...signedInfo.matchAll(/<ds:Reference[^>]*URI="#([^"]+)"[^>]*>[\s\S]*?<ds:DigestValue>([^<]+)<\/ds:DigestValue>/g)].map((r) => ({ uri: r[1], digest: r[2] }));
  const targets = { comprobante: doc, [/Id="([^"]+)"/.exec(sp)[1]]: inScope(sp), [/Id="([^"]+)"/.exec(keyInfo)[1]]: inScope(keyInfo) };
  if (refs.length !== 3) return { ok: false, reason: 'referencias' };
  for (const r of refs) {
    if (!(r.uri in targets)) return { ok: false, reason: `referencia_desconocida:${r.uri}` };
    if (await digestB64(alg.hash, targets[r.uri]) !== r.digest) return { ok: false, reason: r.uri === 'comprobante' ? 'documento_alterado' : 'firma_alterada' };
  }
  const certB64 = /<ds:X509Certificate>([^<]+)<\/ds:X509Certificate>/.exec(keyInfo)?.[1];
  const cert = forge.pki.certificateFromAsn1(forge.asn1.fromDer(forge.util.decode64(certB64)));
  const spki = fromBinary(forge.asn1.toDer(forge.pki.publicKeyToAsn1(cert.publicKey)).getBytes());
  const pub = await crypto.subtle.importKey('spki', spki, { name: 'RSASSA-PKCS1-v1_5', hash: alg.hash }, false, ['verify']);
  const value = Uint8Array.from(atob(/<ds:SignatureValue[^>]*>([^<]+)<\/ds:SignatureValue>/.exec(sig)[1]), (c) => c.charCodeAt(0));
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pub, value, enc.encode(inScope(signedInfo)));
  return ok ? { ok: true, certificate: { subject: rfc2253(cert.subject.attributes), validTo: cert.validity.notAfter.toISOString() } } : { ok: false, reason: 'firma_invalida' };
}
