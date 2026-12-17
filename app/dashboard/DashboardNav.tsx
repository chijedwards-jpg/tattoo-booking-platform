"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home, Users, Calendar, DollarSign, Palette, ShieldAlert, CalendarClock, Settings as SettingsIcon, CreditCard, Images, Zap,
  BookUser, Store, MessageCircle, Wallet, FileSignature, FlaskConical, ShieldCheck,
} from "lucide-react";

const NAV = [
  { href: "/dashboard", label: "Overview", Icon: Home },
  { href: "/dashboard/submissions", label: "Submissions", Icon: Users },
  { href: "/dashboard/clients", label: "Clients", Icon: BookUser },
  { href: "/dashboard/calendar", label: "Calendar", Icon: Calendar },
  { href: "/dashboard/flash", label: "Flash", Icon: Zap },
  { href: "/dashboard/studio", label: "Studio", Icon: Store },
  { href: "/dashboard/settings/pricing", label: "Pricing", Icon: DollarSign },
  { href: "/dashboard/settings/payments", label: "Card deposits", Icon: Wallet },
  { href: "/dashboard/settings/styles", label: "Styles & Time", Icon: Palette },
  { href: "/dashboard/try-estimate", label: "Try an estimate", Icon: FlaskConical },
  { href: "/dashboard/settings/rules", label: "Booking Rules", Icon: ShieldAlert },
  { href: "/dashboard/settings/consent", label: "Consent form", Icon: FileSignature },
  { href: "/dashboard/settings/availability", label: "Availability", Icon: CalendarClock },
  { href: "/dashboard/settings/profile", label: "Profile", Icon: SettingsIcon },
  { href: "/dashboard/settings/instagram", label: "Instagram", Icon: MessageCircle },
  { href: "/dashboard/settings/portfolio", label: "Portfolio", Icon: Images },
  { href: "/dashboard/settings/billing", label: "Billing", Icon: CreditCard },
];

export default function DashboardNav({ showAdmin = false }: { showAdmin?: boolean }) {
  const pathname = usePathname();

  return (
    <nav className="flex-1 space-y-1">
      {NAV.map(({ href, label, Icon }) => {
        const active = href === "/dashboard" ? pathname === "/dashboard" : pathname?.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm transition-colors ${
              active ? "bg-ink-red text-paper" : "text-paper/70 hover:bg-white/5 hover:text-paper"
            }`}
          >
            <Icon size={15} /> {label}
          </Link>
        );
      })}
      {showAdmin && (
        <Link
          href="/admin"
          className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-paper/70 transition-colors hover:bg-white/5 hover:text-paper"
        >
          <ShieldCheck size={15} /> Admin
        </Link>
      )}
    </nav>
  );
}
