import { AuthGate } from "@/components/auth-gate";
import { DetailsProvider } from "@/components/browse/details";
import { LibraryProvider } from "@/lib/library";

/** Everything except /login: needs a token, shares one copy of the library. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate>
      <LibraryProvider>
        <DetailsProvider>{children}</DetailsProvider>
      </LibraryProvider>
    </AuthGate>
  );
}
