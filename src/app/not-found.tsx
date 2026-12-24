import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 px-8 text-center">
      <span className="font-display text-[88px] leading-none font-bold text-gold">404</span>
      <h1 className="m-0 font-display text-[32px] font-bold">LOPTA JE U AUTU</h1>
      <p className="m-0 text-text-2">Ova stranica ne postoji.</p>
      <Link href="/" className="flex h-12 items-center rounded-2xl bg-accent px-6 font-bold text-bg">
        Nazad na teren
      </Link>
    </main>
  );
}
