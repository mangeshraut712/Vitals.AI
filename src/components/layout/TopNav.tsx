'use client';

import { withBasePath } from '@/lib/runtime/paths';
import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence, useScroll, useTransform } from 'framer-motion';
import { useTheme } from 'next-themes';
import {
  Home,
  Database,
  Target,
  ClipboardList,
  Activity,
  Beaker,
  Heart,
  FolderOpen,
  Utensils,
  Dumbbell,
  ChevronDown,
  Wrench,
  BookOpen,
  AlertTriangle,
  Bot,
  Sun,
  Moon,
  Zap,
  Sparkles,
  Menu,
  X,
  type LucideIcon,
} from 'lucide-react';

interface NavItem {
  name: string;
  href?: string;
  icon: LucideIcon;
  children?: { name: string; href: string; icon: LucideIcon }[];
}

const navItems: NavItem[] = [
  { name: 'Home', href: '/', icon: Home },
  { name: 'Experience', href: '/experience', icon: Sparkles },
  {
    name: 'Data',
    icon: Database,
    children: [
      { name: 'Body Comp', href: '/body-comp', icon: Activity },
      { name: 'Biomarkers', href: '/biomarkers', icon: Beaker },
      { name: 'Lifestyle', href: '/lifestyle', icon: Heart },
      { name: 'Vitals Monitor', href: '/vitals', icon: Activity },
      { name: 'Device Hub', href: '/devices', icon: Zap },
      { name: 'Sources', href: '/data-sources', icon: FolderOpen },
    ],
  },
  {
    name: 'Plans',
    icon: ClipboardList,
    children: [
      { name: 'Diet & Supplements', href: '/plans/diet', icon: Utensils },
      { name: 'Exercise', href: '/plans/exercise', icon: Dumbbell },
    ],
  },
  { name: 'Goals', href: '/goals', icon: Target },
  {
    name: 'Tools',
    icon: Wrench,
    children: [
      { name: 'Guides', href: '/tools/guides', icon: BookOpen },
      { name: 'Disclaimers', href: '/tools/disclaimers', icon: AlertTriangle },
      { name: 'Agent [Beta]', href: '/tools/agent', icon: Bot },
      { name: 'Vitals 2.0', href: '/future', icon: Zap },
    ],
  },
];

function isPathActive(pathname: string, item: NavItem): boolean {
  if (item.href) {
    return pathname === item.href || pathname.startsWith(item.href + '/');
  }
  if (item.children) {
    return item.children.some(
      (child) => pathname === child.href || pathname.startsWith(child.href + '/')
    );
  }
  return false;
}

interface DropdownProps {
  item: NavItem;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
}

function NavDropdown({ item, isOpen, onToggle, onClose }: DropdownProps): React.JSX.Element {
  const pathname = usePathname();
  const isActive = isPathActive(pathname, item);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent): void => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen, onClose]);

  return (
    <div ref={dropdownRef} className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={`${item.name.toLowerCase().replace(/\s+/g, '-')}-menu`}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
        className={`
          flex items-center gap-1.5 px-3 py-2 rounded-full text-sm font-medium
          transition-all duration-200
          ${isActive || isOpen
            ? 'text-foreground bg-accent'
            : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
          }
        `}
      >
        <span>{item.name}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          strokeWidth={2}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            id={`${item.name.toLowerCase().replace(/\s+/g, '-')}-menu`}
            role="menu"
            className="absolute top-full left-0 mt-2 min-w-[180px] py-1.5 rounded-xl bg-popover border border-border shadow-lg z-50"
            style={{
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
            }}
          >
            {item.children?.map((child) => {
              const ChildIcon = child.icon;
              const isChildActive = pathname === child.href || pathname.startsWith(child.href + '/');

              return (
                <Link
                  key={child.href}
                  href={child.href}
                  role="menuitem"
                  onClick={onClose}
                  className={`
                    flex items-center gap-2.5 px-3 py-2 mx-1.5 rounded-lg text-sm
                    transition-all duration-150
                    ${isChildActive
                      ? 'text-primary bg-primary/10'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent'
                    }
                  `}
                >
                  <ChildIcon className="w-4 h-4" strokeWidth={1.75} />
                  <span>{child.name}</span>
                </Link>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function NavLink({ item }: { item: NavItem }): React.JSX.Element {
  const pathname = usePathname();
  const isActive = isPathActive(pathname, item);

  return (
    <Link
      href={item.href!}
      className={`
        px-3 py-2 rounded-full text-sm font-medium
        transition-all duration-200
        ${isActive
          ? 'text-foreground bg-accent'
          : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
        }
      `}
    >
      {item.name}
    </Link>
  );
}

function MobileNavPanel({ onNavigate }: { onNavigate: () => void }): React.JSX.Element {
  const pathname = usePathname();

  return (
    <div className="space-y-4">
      {navItems.map((item) => {
        const active = isPathActive(pathname, item);

        if (item.href) {
          const ItemIcon = item.icon;
          return (
            <Link
              key={item.name}
              href={item.href}
              onClick={onNavigate}
              className={`
                flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors
                ${active ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-accent'}
              `}
            >
              <ItemIcon className="w-4 h-4" />
              <span>{item.name}</span>
            </Link>
          );
        }

        return (
          <section key={item.name}>
            <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {item.name}
            </p>
            <div className="mt-1 space-y-1">
              {item.children?.map((child) => {
                const ChildIcon = child.icon;
                const childActive = pathname === child.href || pathname.startsWith(child.href + '/');

                return (
                  <Link
                    key={child.href}
                    href={child.href}
                    onClick={onNavigate}
                    className={`
                      flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors
                      ${childActive ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-accent'}
                    `}
                  >
                    <ChildIcon className="w-4 h-4" />
                    <span>{child.name}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function ThemeToggle(): React.JSX.Element {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  if (!mounted) {
    return <div className="w-8 h-8" />;
  }

  return (
    <button
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      className="p-2 rounded-full text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-all duration-200"
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
    >
      {theme === 'dark' ? (
        <Sun className="w-4 h-4" strokeWidth={2} />
      ) : (
        <Moon className="w-4 h-4" strokeWidth={2} />
      )}
    </button>
  );
}

export function TopNav(): React.JSX.Element {
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { scrollY } = useScroll();

  const logoOpacity = useTransform(scrollY, [0, 60], [1, 0]);
  const logoScale = useTransform(scrollY, [0, 60], [1, 0.8]);
  const pillPadding = useTransform(scrollY, [0, 60], [6, 4]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleDesktopSwitch = (event: MediaQueryListEvent | MediaQueryList): void => {
      if (event.matches) {
        setIsMobileMenuOpen(false);
      }
    };

    handleDesktopSwitch(mediaQuery);
    mediaQuery.addEventListener('change', handleDesktopSwitch);

    return () => {
      mediaQuery.removeEventListener('change', handleDesktopSwitch);
    };
  }, []);

  const handleToggle = (name: string): void => {
    setIsMobileMenuOpen(false);
    setOpenDropdown(openDropdown === name ? null : name);
  };

  const handleClose = (): void => {
    setOpenDropdown(null);
  };

  const handleMobileToggle = (): void => {
    setOpenDropdown(null);
    setIsMobileMenuOpen((prev) => !prev);
  };

  const handleMobileClose = (): void => {
    setIsMobileMenuOpen(false);
  };

  return (
    <>
      <motion.nav
        className="fixed top-0 left-0 right-0 z-50 flex justify-center pt-4 pointer-events-none"
      >
        <motion.div
          className="flex items-center gap-2 bg-background/80 backdrop-blur-xl border border-border shadow-lg rounded-full pointer-events-auto max-w-[calc(100vw-1rem)]"
          style={{ padding: pillPadding }}
        >
          <motion.div style={{ opacity: logoOpacity, scale: logoScale }} className="origin-left">
            <Link href="/" className="flex items-center gap-2 pl-2 pr-3">
              <div className="w-8 h-8 rounded-xl overflow-hidden shadow-sm">
                <Image
                  src={withBasePath('/icons/vitals-logo.png')}
                  alt="Vitals.AI Logo"
                  width={32}
                  height={32}
                  className="w-full h-full object-cover"
                  priority
                />
              </div>
              <span className="text-sm font-semibold text-foreground">Vitals.AI</span>
            </Link>
          </motion.div>

          <motion.div style={{ opacity: logoOpacity }} className="w-px h-6 bg-border hidden lg:block" />

          <div className="hidden lg:flex items-center gap-0.5 px-1">
            {navItems.map((item) =>
              item.children ? (
                <NavDropdown
                  key={item.name}
                  item={item}
                  isOpen={openDropdown === item.name}
                  onToggle={() => handleToggle(item.name)}
                  onClose={handleClose}
                />
              ) : (
                <NavLink key={item.name} item={item} />
              )
            )}
          </div>

          <button
            type="button"
            onClick={handleMobileToggle}
            className="lg:hidden p-2 rounded-full text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-all duration-200"
            aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-navigation-menu"
          >
            {isMobileMenuOpen ? (
              <X className="w-4 h-4" strokeWidth={2} />
            ) : (
              <Menu className="w-4 h-4" strokeWidth={2} />
            )}
          </button>

          <div className="w-px h-6 bg-border" />
          <ThemeToggle />
        </motion.div>
      </motion.nav>

      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
              onClick={handleMobileClose}
              aria-label="Close mobile navigation backdrop"
            />
            <motion.div
              id="mobile-navigation-menu"
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="fixed top-20 left-4 right-4 z-50 lg:hidden vitals-card p-4 max-h-[70vh] overflow-y-auto"
            >
              <MobileNavPanel onNavigate={handleMobileClose} />
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
