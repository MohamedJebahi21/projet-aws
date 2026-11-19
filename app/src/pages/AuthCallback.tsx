import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import SEO from '@/components/SEO';

export default function AuthCallback() {
  const navigate = useNavigate();

  useEffect(() => {
    navigate('/', { replace: true });
  }, [navigate]);

  return (
    <>
      <SEO
        title="Authentication - CineTrekker"
        description="Completing your CineTrekker authentication session."
      />
      <div className="page-container pt-20 flex flex-col items-center justify-center min-h-[70vh] pb-24 md:pb-0">
        <Skeleton className="backdrop-skeleton w-48 mb-4" />
        <p className="text-muted-foreground">Redirecting...</p>
      </div>
    </>
  );
}
