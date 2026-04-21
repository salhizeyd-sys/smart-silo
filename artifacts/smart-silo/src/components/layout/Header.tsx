import { Link, useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { Wheat } from "lucide-react";

export function Header() {
  const [location] = useLocation();

  const links = [
    { href: "/", label: "لوحة التحكم" },
    { href: "/predict", label: "التنبؤات" },
    { href: "/ventilation", label: "التهوية" },
    { href: "/alerts", label: "التنبيهات" },
    { href: "/api-docs", label: "توثيق الـ API" },
  ];

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-card shadow-sm">
      <div className="container mx-auto px-4 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="bg-primary/10 p-2 rounded-md">
            <Wheat className="h-6 w-6 text-primary" />
          </div>
          <span className="text-xl font-bold text-foreground tracking-tight">الصومعة الذكية</span>
        </div>
        
        <nav className="hidden md:flex items-center gap-1">
          {links.map((link) => (
            <Link 
              key={link.href} 
              href={link.href}
              className={cn(
                "px-4 py-2 rounded-md text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground",
                location === link.href ? "bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary" : "text-muted-foreground"
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
      
      {/* Mobile nav (simple scrollable row) */}
      <div className="md:hidden border-t bg-card overflow-x-auto no-scrollbar">
        <nav className="flex px-4 py-2 gap-2 w-max">
          {links.map((link) => (
            <Link 
              key={link.href} 
              href={link.href}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap",
                location === link.href ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
