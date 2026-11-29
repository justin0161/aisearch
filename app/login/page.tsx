import AuthGate from "@/components/AuthGate";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="px-4 py-20">
      <AuthGate title="Sign in to AISearch" subtitle="Use Google or get a one-click email link." />
      {error && <p className="mt-4 text-center text-sm text-bad">{error}</p>}
    </main>
  );
}
