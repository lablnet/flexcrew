import type { ComponentProps, ReactNode } from 'react';
import { MessageBranchingProvider, MessageQueueProvider } from '@flexcrew/ui';
import { FileViewerProvider } from '../../contexts/FileViewerContext.js';
import { InlinePromptsProvider } from '../../contexts/InlinePromptsContext.js';
import { IncognitoContext } from '../../contexts/IncognitoContext.js';
import { ResearchContext } from '../../contexts/ResearchContext.js';
import { MainChatSessionContext } from '../../contexts/InSideChatContext.js';
import { SessionActivityContext } from '../../contexts/SessionActivityContext.js';
import { SessionTitlesProvider } from '../../contexts/SessionTitlesContext.js';
import { TerminalProvider } from '../../contexts/TerminalContext.js';
import { DesktopChatHost } from '../chat/DesktopChatHost.js';
import { SideChatLauncherContext } from '../sideChat/SideChatLauncher.js';
import { VoiceCallProvider } from '../voice/VoiceCallProvider.js';

type Without<T, K extends keyof T> = Omit<T, K>;

interface AppProvidersProps {
  /** The open chat, which cards and Side Chat act on. */
  sessionName: string;
  voice: Without<ComponentProps<typeof VoiceCallProvider>, 'children'>;
  sideChatLauncher: ComponentProps<typeof SideChatLauncherContext.Provider>['value'];
  files: Without<ComponentProps<typeof FileViewerProvider>, 'children'>;
  terminal: Without<ComponentProps<typeof TerminalProvider>, 'children'>;
  /** Command blocks in replies get a Run button. */
  canRunCommands: boolean;
  titles: ComponentProps<typeof SessionTitlesProvider>['value'];
  /** What the other chats are doing, for cards that show a chat's state. */
  activity: ComponentProps<typeof SessionActivityContext.Provider>['value'];
  prompts: ComponentProps<typeof InlinePromptsProvider>['value'];
  branching: ComponentProps<typeof MessageBranchingProvider>['value'];
  queue: ComponentProps<typeof MessageQueueProvider>['value'];
  /** Whether the open chat is incognito, for its header and empty state. */
  incognito: ComponentProps<typeof IncognitoContext.Provider>['value'];
  /** The open chat's Research switch, for the composer. */
  research: ComponentProps<typeof ResearchContext.Provider>['value'];
  children: ReactNode;
}

/**
 * Everything the app's pages and overlays read from context, in the one order they depend on
 * each other (the call owns its state; files, terminal and the chat host sit above the chat's
 * own providers). Markup only: `App` builds the values.
 */
export function AppProviders({ sessionName, voice, sideChatLauncher, files, terminal, canRunCommands, titles, activity, prompts, branching, queue, incognito, research, children }: AppProvidersProps) {
  return (
    <VoiceCallProvider {...voice}>
      <SideChatLauncherContext.Provider value={sideChatLauncher}>
        <FileViewerProvider {...files}>
          <TerminalProvider {...terminal}>
            <DesktopChatHost canRunCommands={canRunCommands}>
              <SessionTitlesProvider value={titles}>
                <SessionActivityContext.Provider value={activity}>
                <InlinePromptsProvider value={prompts}>
                  <MainChatSessionContext.Provider value={sessionName}>
                    <MessageBranchingProvider value={branching}>
                      <MessageQueueProvider value={queue}>
                        <IncognitoContext.Provider value={incognito}>
                          <ResearchContext.Provider value={research}>
                            {children}
                          </ResearchContext.Provider>
                        </IncognitoContext.Provider>
                      </MessageQueueProvider>
                    </MessageBranchingProvider>
                  </MainChatSessionContext.Provider>
                </InlinePromptsProvider>
                </SessionActivityContext.Provider>
              </SessionTitlesProvider>
            </DesktopChatHost>
          </TerminalProvider>
        </FileViewerProvider>
      </SideChatLauncherContext.Provider>
    </VoiceCallProvider>
  );
}
