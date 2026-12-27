import { Accessibility, Contrast, Keyboard, Type } from 'lucide-react';
import { SegmentedControl } from '@flexcrew/ui';
import { SettingsCard, SettingsPageHeader, SettingsRow, ChoiceCards } from './SettingsCard.js';
import { SettingsSwitch } from './ModelList.js';
import { useAccessibilityPrefs } from '../../hooks/useAccessibilityPrefs.js';
import { useDisplayPrefs } from '../../hooks/useDisplayPrefs.js';
import { INTERFACE_SIZE_OPTIONS } from '../../lib/displayPrefs.js';
import { READING_FONT_OPTIONS, SYSTEM_CHOICE_OPTIONS, systemChoiceStatus } from '../../lib/accessibility/accessibilityPrefs.js';

/** Settings → Accessibility. Presentational: the rules live in `lib/accessibility/accessibilityPrefs.ts`. */
export function AccessibilitySettings() {
  const a11y = useAccessibilityPrefs();
  const display = useDisplayPrefs();
  const { prefs, applied, update } = a11y;
  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={Accessibility} title="Accessibility">
        Make FlexCrew easier to read and use. Changes apply instantly and are saved on this device.
      </SettingsPageHeader>

      <SettingsCard icon={Type} title="Reading" description="Fonts, size and spacing for all text in the app. Code keeps its own font.">
        <SettingsRow label="Font" description="Some readers find one of these easier than the default." stacked>
          <ChoiceCards name="Font" value={prefs.readingFont} onChange={readingFont => update({ readingFont })}
            options={READING_FONT_OPTIONS.map(o => ({ value: o.id, label: o.label, description: o.hint }))} />
        </SettingsRow>
        <SettingsRow label="Text size" description="Scales text and spacing across the app. Default gets a little denser in a small window. Also in Appearance.">
          <SegmentedControl label="Text size" value={display.prefs.interfaceSize} onChange={interfaceSize => display.update({ interfaceSize })} options={INTERFACE_SIZE_OPTIONS} />
        </SettingsRow>
        <SettingsRow label="Wider text spacing" description="More room between letters, words and lines.">
          <SettingsSwitch label="Wider text spacing" checked={prefs.wideTextSpacing} onChange={wideTextSpacing => update({ wideTextSpacing })} />
        </SettingsRow>
        <SettingsRow label="Underline links" description="Show links by an underline, not by colour alone.">
          <SettingsSwitch label="Underline links" checked={prefs.underlineLinks} onChange={underlineLinks => update({ underlineLinks })} />
        </SettingsRow>
      </SettingsCard>

      <SettingsCard icon={Contrast} title="Motion and contrast">
        <SettingsRow label="Reduce motion" description={`Turns off animations and smooth scrolling. ${systemChoiceStatus(prefs.reduceMotion, applied.reduceMotion)}`}>
          <SegmentedControl label="Reduce motion" value={prefs.reduceMotion} onChange={reduceMotion => update({ reduceMotion })} options={SYSTEM_CHOICE_OPTIONS} />
        </SettingsRow>
        <SettingsRow label="Increase contrast" description={`Makes grey text and borders darker or lighter so they stand out. Works with every theme. ${systemChoiceStatus(prefs.moreContrast, applied.moreContrast)}`}>
          <SegmentedControl label="Increase contrast" value={prefs.moreContrast} onChange={moreContrast => update({ moreContrast })} options={SYSTEM_CHOICE_OPTIONS} />
        </SettingsRow>
      </SettingsCard>

      <SettingsCard icon={Keyboard} title="Keyboard and screen readers">
        <SettingsRow label="Always show the focus outline" description="Draws a thick outline around the control in focus, also after a click.">
          <SettingsSwitch label="Always show the focus outline" checked={prefs.focusAlways} onChange={focusAlways => update({ focusAlways })} />
        </SettingsRow>
        <SettingsRow label="Announce replies" description="Your screen reader says when a reply finishes, or when FlexCrew needs your approval or an answer.">
          <SettingsSwitch label="Announce replies" checked={prefs.announceReplies} onChange={announceReplies => update({ announceReplies })} />
        </SettingsRow>
      </SettingsCard>
    </div>
  );
}
