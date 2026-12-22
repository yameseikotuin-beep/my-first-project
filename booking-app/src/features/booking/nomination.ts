import 'server-only';

import { getPublicPractitioners } from '@/lib/public-data';
import type { CustomerType } from '@/lib/customer-type';
import type { PublicPractitionerRow } from '@/lib/supabase/database.types';

// 担当者の指名（「通院中の方」の入り口だけ。施術者の管理を使っているときだけ選べる）
// URL の ?p= に担当者の ID か「any」（指名なし）を入れて、日時の選択・入力の画面へ引き継ぐ。

export const NO_NOMINATION = 'any';

export type Nomination =
  /** 指名を受け付けない（はじめての方・施術者の管理を使っていない） */
  | { enabled: false; query: string }
  /** 指名を受け付けるが、まだ選んでいない（または選んだ担当者が選べなくなった） */
  | { enabled: true; chosen: false; practitioners: PublicPractitionerRow[] }
  /** 選んだ担当者（null は指名なし） */
  | { enabled: true; chosen: true; practitioner: PublicPractitionerRow | null; query: string };

export async function resolveNomination(serviceId: string, type: CustomerType, p: unknown): Promise<Nomination> {
  if (type !== 'returning') return { enabled: false, query: '' };
  const practitioners = await getPublicPractitioners(serviceId);
  if (practitioners.length === 0) return { enabled: false, query: '' };
  if (p === NO_NOMINATION) return { enabled: true, chosen: true, practitioner: null, query: `&p=${NO_NOMINATION}` };
  const practitioner = practitioners.find((x) => x.id === p);
  if (!practitioner) return { enabled: true, chosen: false, practitioners };
  return { enabled: true, chosen: true, practitioner, query: `&p=${practitioner.id}` };
}

/** 選択内容に表示する担当者（指名を受け付けないときは undefined） */
export function nominationLabel(n: Nomination): string | undefined {
  if (!n.enabled || !n.chosen) return undefined;
  return n.practitioner ? n.practitioner.name : '指名なし';
}
