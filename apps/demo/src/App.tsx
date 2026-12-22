import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './components/ui.js';
import { HistoryPage } from './pages/HistoryPage.js';
import { ImportPage } from './pages/ImportPage.js';
import { OverviewPage } from './pages/OverviewPage.js';
import { PlannerPage } from './pages/PlannerPage.js';
import { PrioritiesPage } from './pages/PrioritiesPage.js';
import { SettingsPage } from './pages/SettingsPage.js';
import { SubjectPage, SubjectsPage } from './pages/SubjectsPage.js';
import { TopicPage, TopicsPage } from './pages/TopicsPage.js';
import { href, useRoute } from './router.js';
import { useStudy } from './study.js';

const NAVIGATION: { path: string; label: string; icon: IconName }[] = [
  { path: 'overview', label: 'Overview', icon: 'overview' },
  { path: 'subjects', label: 'Subjects', icon: 'subjects' },
  { path: 'topics', label: 'Topic performance', icon: 'topics' },
  { path: 'history', label: 'Assessment history', icon: 'history' },
  { path: 'priorities', label: 'Revision priorities', icon: 'priorities' },
  { path: 'planner', label: 'Revision planner', icon: 'planner' },
  { path: 'import', label: 'Import data', icon: 'import' },
  { path: 'settings', label: 'Settings', icon: 'settings' },
];

function Page({ route }: { route: string[] }) {
  const [section, first, second] = route;
  switch (section) {
    case 'subjects':
      return first ? <SubjectPage name={first} /> : <SubjectsPage />;
    case 'topics':
      return first && second ? <TopicPage subject={first} topic={second} /> : <TopicsPage />;
    case 'history':
      return <HistoryPage />;
    case 'priorities':
      return <PrioritiesPage />;
    case 'planner':
      return <PlannerPage />;
    case 'import':
      return <ImportPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <OverviewPage />;
  }
}

function useTheme() {
  const [dark, setDark] = useState(() => {
    const saved = document.documentElement.dataset.theme ?? readSavedTheme();
    return saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  });
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
  const toggle = () => {
    setDark(!dark);
    try {
      localStorage.setItem('openstudy-demo-theme', dark ? 'light' : 'dark');
    } catch {
      // The choice simply lasts until the page is closed.
    }
  };
  return { dark, toggle };
}

function readSavedTheme(): string | null {
  try {
    return localStorage.getItem('openstudy-demo-theme');
  } catch {
    return null;
  }
}

export function App() {
  const route = useRoute();
  const { dark, toggle } = useTheme();
  const { message, dismissMessage } = useStudy();
  const [menuOpen, setMenuOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const address = route.join('/');
  const section = route[0] ?? 'overview';
  const current = NAVIGATION.find((item) => item.path === section) ?? NAVIGATION[0]!;

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = `${current.label} – OpenStudy demo`;
  }, [address, current.label]);

  useEffect(() => {
    if (!message || message.failed) return;
    const timer = setTimeout(dismissMessage, 4000);
    return () => clearTimeout(timer);
  }, [message, dismissMessage]);

  return (
    <div className="app">
      <button className="skip-link" onClick={() => main.current?.focus()}>
        Skip to content
      </button>
      <aside className={menuOpen ? 'sidebar open' : 'sidebar'}>
        <div className="brand">
          <img src="./favicon.svg" alt="" width="28" height="28" />
          OpenStudy
          <button
            className="button quiet menu-button"
            aria-expanded={menuOpen}
            aria-label="Menu"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <Icon name={menuOpen ? 'close' : 'menu'} />
          </button>
        </div>
        <nav aria-label="Main" onClick={() => setMenuOpen(false)}>
          {NAVIGATION.map((item) => (
            <a
              key={item.path}
              href={href(item.path)}
              aria-current={item === current ? 'page' : undefined}
            >
              <Icon name={item.icon} />
              {item.label}
            </a>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button className="button quiet" onClick={toggle}>
            <Icon name={dark ? 'sun' : 'moon'} />
            {dark ? 'Light theme' : 'Dark theme'}
          </button>
          <p className="muted">
            A demo that runs the OpenStudy engine in your browser. The sample records are synthetic,
            and nothing you enter leaves this device.
          </p>
          <p>
            <a href="https://github.com/Ethdia27/OpenStudy">Source code on GitHub</a>
          </p>
        </div>
      </aside>
      <main ref={main} tabIndex={-1} key={address}>
        <Page route={route} />
      </main>
      <div className="toast-area" role="status">
        {message && (
          <div className={message.failed ? 'toast failed' : 'toast'}>
            <Icon name={message.failed ? 'warning' : 'check'} />
            <span>{message.text}</span>
            <button className="button quiet" aria-label="Dismiss" onClick={dismissMessage}>
              <Icon name="close" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
