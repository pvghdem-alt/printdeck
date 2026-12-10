import React from 'react';
import { Printer, FolderPlus } from 'lucide-react';

export type WorkspaceTab = 'queue' | 'pages' | 'presets';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  hasPrintableDocs: boolean;
  isCompiling: boolean;
  onPrimaryAction: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onTabChange,
  hasPrintableDocs,
  isCompiling,
  onPrimaryAction,
}) => {
  const navItems: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'queue', label: '佇列排序' },
    { id: 'pages', label: '頁面順序' },
    { id: 'presets', label: '列印預設' },
  ];

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-3 py-3 sm:gap-8 sm:px-6 sm:py-3.5">
        <button
          type="button"
          onClick={() => onTabChange('queue')}
          className="text-base font-bold tracking-tight text-slate-900 sm:text-lg whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700"
        >
          PrintDeck
        </button>

        <nav aria-label="主要工作區切換" className="flex items-center gap-3 sm:gap-6">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onTabChange(item.id)}
                className={`relative py-1.5 text-xs font-medium transition-colors duration-150 sm:text-sm whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 ${
                  active
                    ? 'text-blue-700'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[13px] sm:-bottom-[15px] h-0.5 bg-blue-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            disabled={isCompiling}
            onClick={onPrimaryAction}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white transition-colors duration-150 hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 sm:gap-2 sm:px-4 sm:text-sm whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            {hasPrintableDocs ? (
              <>
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>{isCompiling ? '編譯中...' : '批次列印'}</span>
              </>
            ) : (
              <>
                <FolderPlus className="h-4 w-4" aria-hidden="true" />
                <span>匯入 PDF</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
