
import { useTranslate } from '../../../lib/i18n/useTranslate';
import type { FieldDefinition } from '../propRules';
import { spreadInField, type SpreadView } from './spreadDisplay';
import './spreadMark.css';

export function SpreadChip({ view, field }: { readonly view: SpreadView | undefined; readonly field: FieldDefinition }) {
  const translate = useTranslate();
  const mark = spreadInField(view);
  if (mark === undefined) {
    return undefined;
  }
  const tip = translate(mark.tip, { source: mark.source });
  const unknown = view?.unknown === true;
  const stacked = !unknown && (field.type === 'code' || field.type === 'attrs');
  return (
    <div className={`prop-spread-slot${unknown ? ' is-unknown' : ''}${stacked ? ' is-stacked' : ''}`} onClick={(event) => enterControl(event.currentTarget)}>
      <span className={`prop-spread ${mark.tone}`} role="img" tabIndex={0} aria-label={tip} data-tooltip={tip}>
        {mark.source}
      </span>
    </div>
  );
}

const ENTERABLE = 'input:not([type="color"]), textarea, [contenteditable="true"], button.dd-trigger';

function enterControl(slot: HTMLElement): void {
  for (let sibling = slot.nextElementSibling; sibling !== null; sibling = sibling.nextElementSibling) {
    const target = sibling.matches(ENTERABLE) ? sibling : sibling.querySelector(ENTERABLE);
    if (target instanceof HTMLElement) {
      if (target.matches('button')) {
        target.click();
      } else {
        target.focus();
      }
      return;
    }
  }
}
