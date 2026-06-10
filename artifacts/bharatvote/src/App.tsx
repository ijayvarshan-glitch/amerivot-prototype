import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useGetSession, setCsrfToken, getGetSessionQueryKey } from "@workspace/api-client-react";
import { useEffect } from "react";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import VoterDashboard from "@/pages/voter";
import AdminDashboard from "@/pages/admin";

const queryClient = new QueryClient();

function AuthGateway() {
  const { data: session, isLoading } = useGetSession({
    query: {
      queryKey: getGetSessionQueryKey(),
      retry: false,
    }
  });
  const [location, setLocation] = useLocation();

  useEffect(() => {
    if (!isLoading && session) {
      if (session.authenticated && session.csrf) {
        setCsrfToken(session.csrf);
      } else {
        setCsrfToken(null);
      }
      if (session.authenticated) {
        if (session.role === "admin" && location !== "/admin") {
          setLocation("/admin");
        } else if (session.role === "voter" && location !== "/voter") {
          setLocation("/voter");
        }
      } else {
         if (location !== "/") {
             setLocation("/");
         }
      }
    }
  }, [session, isLoading, location, setLocation]);

  if (isLoading) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-background text-foreground">
        <div className="text-center">
          <p className="text-sm font-medium animate-pulse text-muted-foreground">Connecting to BharatVote...</p>
        </div>
      </div>
    );
  }

  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/voter" component={VoterDashboard} />
      <Route path="/admin" component={AdminDashboard} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL?.replace(/\/$/, "")}>
          <AuthGateway />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
