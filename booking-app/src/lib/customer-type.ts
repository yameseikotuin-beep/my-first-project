// 予約の区分（「はじめての方」「通院中の方」）とメニューの対象

export const CUSTOMER_TYPES = ['new', 'returning'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];
export type ServiceAudience = 'all' | CustomerType;

export const CUSTOMER_TYPE_LABEL: Record<CustomerType, string> = { new: 'はじめての方', returning: '通院中の方' };
/** 管理画面などで使う短い表示 */
export const CUSTOMER_TYPE_SHORT: Record<CustomerType, string> = { new: '新規', returning: '通院中' };
export const AUDIENCE_LABEL: Record<ServiceAudience, string> = {
  all: '両方',
  new: 'はじめての方のみ',
  returning: '通院中の方のみ',
};

export function parseCustomerType(value: unknown): CustomerType | null {
  return value === 'new' || value === 'returning' ? value : null;
}

/** メニューをその区分の入り口に表示するか */
export function isServiceFor(audience: string, type: CustomerType): boolean {
  return audience === 'all' || audience === type;
}
