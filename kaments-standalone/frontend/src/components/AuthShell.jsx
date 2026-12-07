export default function AuthShell({ children }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--k-cream)] p-6">
      {children}
    </main>
  );
}
