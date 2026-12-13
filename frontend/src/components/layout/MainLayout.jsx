import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import Header from './Header';
import Footer from './Footer';
import MobileBottomNav from './MobileBottomNav';
import InstallPrompt from '../InstallPrompt';
import CustomCursor from '../CustomCursor';
import { useReducedMotion } from '../../hooks/useReducedMotion';

function MainLayout() {
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    document.documentElement.dataset.reduceAnimation = reduceMotion ? 'true' : 'false';
    return () => {
      delete document.documentElement.dataset.reduceAnimation;
    };
  }, [reduceMotion]);

  return (
    <div className="min-h-screen flex flex-col relative selection:bg-red-600 selection:text-white">
      <CustomCursor />
      <Header />
      <main className="flex-1 relative z-10">
        <Outlet />
      </main>
      <div className="relative z-10 pb-16 md:pb-0">
        <Footer />
      </div>
      <MobileBottomNav />
      <InstallPrompt />
    </div>
  );
}

export default MainLayout;
