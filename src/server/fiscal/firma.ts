// Firma XAdES-BES del SRI (módulo reutilizado de Beauty Shop). El certificado real vive SOLO en secretos del servidor
// (SRI_P12_B64 / SRI_P12_PASSWORD). Sin él se usa un CERTIFICADO DE PRUEBA FICTICIO generado en memoria al arrancar,
// nunca guardado en disco ni en Git: los documentos firmados así se marcan "certificado de prueba" y no tienen validez.
import forge from "node-forge";
// @ts-expect-error módulo JS reutilizado
import { createSigner } from "@/lib/sri/sri-signer.js";

type Firmador = { sign(xml: string): Promise<string>; info: { subject: string; validTo: string }; prueba: boolean };
const g = globalThis as unknown as { __ahpFirmador?: Promise<Firmador> };

export function certificadoPrueba(): { p12Base64: string; password: string } {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01" + forge.util.bytesToHex(forge.random.getBytesSync(8));
  cert.validity.notBefore = new Date(Date.now() - 86_400_000);
  cert.validity.notAfter = new Date(Date.now() + 365 * 86_400_000);
  const attrs = [{ name: "commonName", value: "CERTIFICADO DE PRUEBA FICTICIO - SIN VALIDEZ" }, { name: "organizationName", value: "Al Horno Pizzas DEMO" }, { name: "countryName", value: "EC" }];
  cert.setSubject(attrs); cert.setIssuer(attrs);
  cert.setExtensions([{ name: "basicConstraints", cA: false }, { name: "keyUsage", digitalSignature: true, nonRepudiation: true }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const password = forge.util.bytesToHex(forge.random.getBytesSync(12));
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { algorithm: "3des" });
  return { p12Base64: forge.util.encode64(forge.asn1.toDer(p12).getBytes()), password };
}

export function firmador(): Promise<Firmador> {
  if (!g.__ahpFirmador) {
    g.__ahpFirmador = (async () => {
      const real = process.env.SRI_P12_B64 && process.env.SRI_P12_PASSWORD;
      const c = real ? { p12Base64: process.env.SRI_P12_B64!, password: process.env.SRI_P12_PASSWORD! } : certificadoPrueba();
      const s = await createSigner(c);
      return { sign: (x: string) => s.sign(x), info: s.info, prueba: !real };
    })();
  }
  return g.__ahpFirmador;
}
