
import { useEffect, useState } from 'react';
import type { Attr } from '../../../../shared/page/pageNode';
import type { Translator } from '../../../../shared/properties/i18n/messageRef';
import type { SpreadFieldReading } from '../../../editor/spread/spreadFields';
import { reportActionToast } from '../../../ui/errorNotices';
import type { FieldDefinition } from '../propRules';
import type { ValueChange } from '../bindingTypes';
import { spreadText, spreadView, spreadWrite, type SpreadView } from './spreadDisplay';

export interface SpreadFieldInput {
  readonly spread: SpreadFieldReading | undefined;
  readonly field: FieldDefinition;
  readonly written: Attr | undefined;
  readonly nodeKey: string | undefined;
  readonly onChange: ValueChange;
  readonly translate: Translator;
}

export interface SpreadFieldState {
  readonly view: SpreadView | undefined;
  readonly shown: Attr | undefined;
  readonly onChange: ValueChange;
  readonly placeholder: string | undefined;
  readonly unknown: boolean;
  readonly keepsDefault: boolean;
  readonly leave: () => void;
}

export function useSpreadField(input: SpreadFieldInput): SpreadFieldState {
  const { spread, field, written, nodeKey, onChange, translate } = input;
  const view = spread === undefined ? undefined : spreadView(spread, field, written);
  const [emptied, setEmptied] = useState(false);
  useEffect(() => setEmptied(false), [nodeKey, field.name]);
  if (spread === undefined || view === undefined || (view.mark === undefined && !spread.underneath)) {
    return { view, shown: written, onChange, placeholder: undefined, unknown: false, keepsDefault: false, leave: () => undefined };
  }
  const write: ValueChange = (given, immediate) => {
    const cleared = spread.underneath && given?.type === 'string' && given.value === '';
    const next = cleared ? undefined : given;
    const decision = spreadWrite(view, { written, next, immediate: immediate === true });
    setEmptied(next === undefined && immediate !== true && spread.underneath);
    switch (decision) {
      case 'write':
        onChange(next, immediate);
        return;
      case 'ignore':
        return;
      case 'refuse':
        reportActionToast(translate('props.spread.cannotRemove', { source: view.mark?.source ?? '' }), 'info', []);
        return;
      default: {
        const exhaustive: never = decision;
        return exhaustive;
      }
    }
  };
  const supplied = emptied ? spreadText(view) : undefined;
  const blank = view.unknown || emptied ? '' : undefined;
  return {
    view,
    shown: emptied ? undefined : view.shown,
    onChange: write,
    placeholder: supplied ?? blank,
    unknown: view.unknown && !emptied,
    keepsDefault: spread.underneath,
    leave: () => setEmptied(false),
  };
}
