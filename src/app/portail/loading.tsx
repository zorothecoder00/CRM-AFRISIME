import AppLoading from "@/app/(app)/loading";

// Le portail n'a pas de layout partagé (PortalShell est rendu par chaque
// page) : le squelette porte donc ses propres marges.
export default function PortalLoading() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8">
      <AppLoading />
    </div>
  );
}
