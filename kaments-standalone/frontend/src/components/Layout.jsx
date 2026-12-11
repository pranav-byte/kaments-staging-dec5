import { Navigate, Outlet, useLocation, useMatch } from "react-router-dom";
import { useMe } from "@/context/MeContext";
import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import Header from "@/components/Header";
import Sidebar from "@/components/Sidebar";
import RightRail from "@/components/RightRail";
import MobileNav from "@/components/MobileNav";

export default function Layout() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const exploring = useMatch("/communities");
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);
  const { me } = useMe();
  const messaging = loc.pathname === "/messages" || loc.pathname.startsWith("/messages/");
  const wide = loc.pathname.startsWith("/admin") || loc.pathname.startsWith("/mod");
  if (me && me.username_set === false && loc.pathname !== "/welcome") return <Navigate to="/welcome" replace />;
  if (loc.pathname === "/welcome") return (
    <div className="min-h-screen page-bg">
      <Header onMenu={() => {}} minimal />
      <main className="max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-10 py-10 flex justify-center"><Outlet /></main>
    </div>
  );
  return (
    <div className="min-h-screen page-bg">
      <Header onMenu={() => setOpen(true)} />
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="bg-[var(--k-cream)] border-r-2 border-[var(--k-edge)] w-[290px] overflow-y-auto">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <Sidebar hideDirectory={Boolean(exploring)} />
        </SheetContent>
      </Sheet>
      <div className={`max-w-[1500px] mx-auto px-4 sm:px-6 lg:px-10 flex gap-8 ${messaging ? "py-4 sm:py-6" : "py-8"}`}>
        <aside className={`hidden lg:block shrink-0 ${messaging ? "w-[210px] xl:w-[240px]" : "w-[280px]"}`}>
          <div className="sticky top-[96px] max-h-[calc(100vh-110px)] overflow-y-auto thin-scroll pr-3">
            <Sidebar hideDirectory={Boolean(exploring)} />
          </div>
        </aside>
        <main className="flex-1 min-w-0 pb-20 lg:pb-0">
          <Outlet />
        </main>
        {!wide && !messaging && !exploring && (
          <aside className="hidden xl:block w-[340px] shrink-0">
            <div className="sticky top-[96px] max-h-[calc(100vh-110px)] overflow-y-auto thin-scroll pr-2 pb-2"><RightRail /></div>
          </aside>
        )}
      </div>
      <MobileNav />
    </div>
  );
}
