import { useEffect, useState } from 'react';

export default function useViewport() {
  const getViewport = () => ({
    width: window.innerWidth,
    height: window.innerHeight,
    isMobile: window.innerWidth <= 640,
    isTablet: window.innerWidth <= 1100,
  });

  const [viewport, setViewport] = useState(getViewport);

  useEffect(() => {
    const handleResize = () => setViewport(getViewport());
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return viewport;
}
