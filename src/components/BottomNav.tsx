import { BookOpen, ClipboardCheck, Gamepad2, Home, User } from 'lucide-react';
import { t } from '../i18n/translations';
import type { AppLang } from '../types';

export type MainTab = 'home' | 'learn' | 'practice' | 'games' | 'me';

interface BottomNavProps {
  active: MainTab;
  lang: AppLang;
  onChange: (tab: MainTab) => void;
}

export function BottomNav({ active, lang, onChange }: BottomNavProps) {
  const items: { id: MainTab; label: string; Icon: typeof Home }[] = [
    { id: 'home', label: t(lang, 'navHome'), Icon: Home },
    { id: 'learn', label: t(lang, 'navLearn'), Icon: BookOpen },
    { id: 'practice', label: t(lang, 'navPractice'), Icon: ClipboardCheck },
    { id: 'games', label: t(lang, 'navGames'), Icon: Gamepad2 },
    { id: 'me', label: t(lang, 'navMe'), Icon: User },
  ];

  return (
    <nav className="bottom-nav" aria-label="Primary">
      <div className="bottom-nav-inner">
        {items.map(({ id, label, Icon }) => (
          <button
            key={id}
            id={`nav-${id}`}
            type="button"
            className={`nav-item ${active === id ? 'active' : ''}`}
            onClick={() => onChange(id)}
            aria-current={active === id ? 'page' : undefined}
          >
            <Icon size={21} strokeWidth={active === id ? 2.4 : 1.9} />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
