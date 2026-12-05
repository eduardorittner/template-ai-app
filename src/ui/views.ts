/**
 * The view registry. A view is a page next to the chat, with its own URL
 * (/view/<id>). Proteus starts with one view, Integrations; agents add the
 * others for each use case. To add a view, write src/views/<id>.ts that exports a View, and add
 * it to VIEWS below. The nav lists the views in this order.
 */
import type { Raw } from '../core/html';
import { getState } from '../core/state';
import { integrationsView } from '../views/integrations';

export interface View {
  /** URL segment and DOM id suffix. Lowercase letters, digits and "-". */
  id: string;
  /** Name in the nav. One or two words. */
  label: string;
  /** Tooltip in the nav: what the view shows. */
  title: string;
  /** Renders the view. The result is the content of <section id="view">. */
  render(): Raw;
}

export const VIEWS: View[] = [integrationsView];

export function findView(id: string | null): View | null {
  return VIEWS.find((v) => v.id === id) ?? null;
}

/** The view to show: the last one opened, else the first. */
export function currentView(): View | null {
  return findView(getState().view) ?? VIEWS[0] ?? null;
}
