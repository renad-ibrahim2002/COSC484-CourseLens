import { Link, Outlet, useLocation } from 'react-router-dom';
import { MailWarning } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useEffect } from 'react';
import Header from './Header';
import Footer from './Footer';

/** Signed-in users who have not verified their email can browse but not post. */
function VerifyBanner() {
  const { user } = useAuth();
  const loc = useLocation();
  if (!user || user.isVerified) return null;
  return (
    <div role="status" className="border-b border-warn-ink/20 bg-warn-soft text-warn-ink">
      <div className="container-page flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
        <MailWarning className="size-4 shrink-0" aria-hidden />
        <span>Verify your email to post reviews, ratings and resources.</span>
        <Link
          to="/verify-email"
          state={{ email: user.email, next: loc.pathname + loc.search }}
          className="font-semibold underline underline-offset-2"
        >
          Enter your code
        </Link>
      </div>
    </div>
  );
}

export default function Layout() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <Header />
      <VerifyBanner />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}
