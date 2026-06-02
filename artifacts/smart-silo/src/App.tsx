import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout/Layout";
import Dashboard from "@/pages/Dashboard";
import Predict from "@/pages/Predict";
import Ventilation from "@/pages/Ventilation";
import Alerts from "@/pages/Alerts";
import ApiDocs from "@/pages/ApiDocs";
import NotFound from "@/pages/not-found";
import { useSupabaseRealtime } from "@/hooks/use-supabase-realtime";

const queryClient = new QueryClient();

function RealtimeSync() {
  useSupabaseRealtime();
  return null;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/predict" component={Predict} />
      <Route path="/ventilation" component={Ventilation} />
      <Route path="/alerts" component={Alerts} />
      <Route path="/api-docs" component={ApiDocs} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RealtimeSync />
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Layout>
            <Router />
          </Layout>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
