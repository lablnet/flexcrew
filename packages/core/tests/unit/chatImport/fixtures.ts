/**
 * Export samples shaped like real ChatGPT and Claude exports (field names as documented by
 * the community, since neither vendor publishes a schema). Kept small and readable.
 */

const node = (id: string, parent: string | null, children: string[], message: Record<string, unknown> | null) => ({ id, parent, children, message });
const msg = (role: string, parts: unknown[], extra: Record<string, unknown> = {}) => ({
  id: `m-${Math.random()}`, author: { role }, content: { content_type: 'text', parts }, create_time: 1_710_000_000, weight: 1, recipient: 'all', ...extra,
});

/** A ChatGPT chat where the user edited their first question: the edit is the visible branch. */
export const chatgptConversation = {
  id: 'conv-1',
  conversation_id: 'conv-1',
  title: 'Trip to Hunza',
  create_time: 1_710_000_000.5,
  update_time: 1_710_000_900.25,
  current_node: 'a2',
  mapping: {
    root: node('root', null, ['sys'], null),
    sys: node('sys', 'root', ['u1', 'u1-edit'], msg('system', [''], { weight: 0 })),
    u1: node('u1', 'sys', ['a1'], msg('user', ['Old question'])),
    a1: node('a1', 'u1', [], msg('assistant', ['Old answer'])),
    'u1-edit': node('u1-edit', 'sys', ['ctx'], msg('user', ['Plan a 5 day trip to Hunza'], { create_time: 1_710_000_100 })),
    ctx: node('ctx', 'u1-edit', ['tool-call'], { author: { role: 'user' }, content: { content_type: 'user_editable_context', user_profile: 'x' }, metadata: { is_visually_hidden_from_conversation: true } }),
    'tool-call': node('tool-call', 'ctx', ['tool-out'], { ...msg('assistant', []), content: { content_type: 'code', text: 'search("hunza")' }, recipient: 'browser' }),
    'tool-out': node('tool-out', 'tool-call', ['think'], { ...msg('tool', ['results']), content: { content_type: 'tether_browsing_display' } }),
    think: node('think', 'tool-out', ['a2a'], { ...msg('assistant', []), content: { content_type: 'thoughts', thoughts: [] } }),
    a2a: node('a2a', 'think', ['img'], msg('assistant', ['Day 1: Karimabad.'])),
    img: node('img', 'a2a', ['a2'], { ...msg('user', []), content: { content_type: 'multimodal_text', parts: [{ content_type: 'image_asset_pointer', asset_pointer: 'file-service://file-abc' }, 'Is this the fort?'] } }),
    a2: node('a2', 'img', [], msg('assistant', ['Yes, that is Baltit Fort.'], { create_time: 1_710_000_900 })),
  },
};

/** ChatGPT project/folder records sit in the same list without a mapping. */
export const chatgptFolderRecord = { id: 'folder-1', title: 'Travel', kind: 'project' };

export const chatgptEmptyConversation = {
  id: 'conv-empty', title: 'Nothing', create_time: 1_710_000_000, current_node: 'r',
  mapping: { r: node('r', null, [], null) },
};

/** Older Claude export: plain `text`. */
export const claudeTextConversation = {
  uuid: 'c-1', name: 'Budget help', created_at: '2026-03-01T10:00:00.000Z', updated_at: '2026-03-01T10:05:00.000Z',
  chat_messages: [
    { uuid: 'x1', sender: 'human', text: 'Help me budget', created_at: '2026-03-01T10:00:00.000Z', attachments: [{ file_name: 'bank.csv', extracted_content: 'secret rows' }], files: [] },
    { uuid: 'x2', sender: 'assistant', text: 'Sure, start with income.', created_at: '2026-03-01T10:01:00.000Z' },
  ],
};

/** Newer Claude export: content blocks, thinking and tool steps, and an edited (branched) message. */
export const claudeBlocksConversation = {
  uuid: 'c-2', name: '', created_at: '2026-03-02T09:00:00Z', updated_at: '2026-03-02T09:30:00Z',
  chat_messages: [
    { uuid: 'y1', parent_message_uuid: '00000000-0000-4000-8000-000000000000', sender: 'human', text: '', content: [{ type: 'text', text: 'Write a haiku about rain' }], created_at: '2026-03-02T09:00:00Z' },
    { uuid: 'y2', parent_message_uuid: 'y1', sender: 'assistant', content: [{ type: 'text', text: 'First draft' }], created_at: '2026-03-02T09:01:00Z' },
    { uuid: 'y3', parent_message_uuid: 'y1', sender: 'assistant', content: [
      { type: 'thinking', thinking: 'Consider imagery' },
      { type: 'tool_use', name: 'search', input: {} },
      { type: 'text', text: 'Soft rain on tin roofs' },
    ], created_at: '2026-03-02T09:02:00Z' },
  ],
};
