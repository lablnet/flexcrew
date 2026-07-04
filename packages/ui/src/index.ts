// Theme: seeds, derivation, persistence and the live controller.
export * from './theme/color.js';
export * from './theme/themes.js';
export * from './theme/themeStorage.js';
export * from './theme/themeShare.js';
export * from './theme/themeController.js';

// Pure helpers.
export * from './lib/roving.js';
export * from './lib/commandPalette.js';

// Behaviour hooks.
export * from './hooks/useTheme.js';
export * from './hooks/useContextMenu.js';
export * from './hooks/useRadioGroupKeys.js';
export * from './hooks/useDismissOnOutsideClick.js';

// Primitives.
export * from './components/ui/AppDialog.js';
export * from './components/ui/ConfirmDialog.js';
export * from './components/ui/ContextMenu.js';
export * from './components/ui/EmptyState.js';
export * from './components/ui/InlineError.js';
export * from './components/ui/SegmentedControl.js';
export * from './components/ui/Skeleton.js';

// Shell building blocks (presentational; hosts supply data and handlers).
export * from './components/shell/AppErrorScreen.js';
export * from './components/shell/AppLoadingScreen.js';
export * from './components/shell/CommandPalette.js';
export * from './components/shell/ModeSelect.js';
export * from './components/shell/PageHeader.js';
export * from './components/shell/RailButton.js';
export * from './components/shell/SessionRow.js';
export * from './components/shell/SidebarNavItem.js';
