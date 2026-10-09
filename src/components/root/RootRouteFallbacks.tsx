import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import {
  buildRouteErrorDiagnostics,
  getAdminSessionState,
  getLastAdminActionContext,
} from "@/lib/admin-runtime";

export function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link to="/" className="soft-button-primary inline-flex justify-center">
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const session = getAdminSessionState();
  console.error(
    "[TanStackRootError] route failed",
    buildRouteErrorDiagnostics({
      error,
      adminSessionPresent: session.present,
      adminSessionValid: session.valid,
      actionContext: getLastAdminActionContext(),
    }),
  );
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="soft-button-primary inline-flex justify-center"
          >
            Try again
          </button>
          <a href="/" className="soft-button-secondary inline-flex justify-center">
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}
