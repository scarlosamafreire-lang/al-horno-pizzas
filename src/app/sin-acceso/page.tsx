import Link from "next/link";
export const metadata = { title: "Sin acceso" };
export default function SinAcceso() {
  return (
    <main className="min-h-dvh flex items-center justify-center p-6 text-center">
      <div className="max-w-md">
        <h1 className="condensada uppercase text-[2.6rem]">Esta sección no es de tu rol</h1>
        <p className="text-oregano mt-2">Si necesitas entrar, pídele a la propietaria que revise tus permisos.</p>
        <Link href="/" className="inline-block mt-5 rounded-lg bg-albahaca text-white px-5 py-3 font-semibold">Ir a mi pantalla</Link>
      </div>
    </main>
  );
}
