import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getPublicInfo, getPublicServices } from '@/lib/public-data';
import { StepBar } from '@/features/booking/steps';
import { Notice } from '@/components/ui/notice';
import { formatPrice } from '@/lib/time';
import { CUSTOMER_TYPE_LABEL, isServiceFor, parseCustomerType } from '@/lib/customer-type';

export const metadata: Metadata = { title: 'メニューの選択' };

// 手順1：メニュー選択（「はじめての方」「通院中の方」それぞれ向けのメニューだけを表示する）
export default async function MenuPage({ params }: PageProps<'/menu/[type]'>) {
  const type = parseCustomerType((await params).type);
  if (!type) notFound();
  const info = await getPublicInfo();
  if (!info) notFound();
  const services = (await getPublicServices()).filter((s) => isServiceFor(s.audience, type));
  return (
    <>
      <StepBar current={1} />
      <p className="mb-1 inline-block rounded-full bg-primary-soft px-3 py-0.5 text-sm font-bold text-primary-strong">
        {CUSTOMER_TYPE_LABEL[type]}
      </p>
      <h1 className="mb-3 text-xl font-bold">メニューを選んでください</h1>
      {services.length === 0 ? (
        <Notice>現在、WEBで予約できるメニューはありません。</Notice>
      ) : (
        <ul className="space-y-3">
          {services.map((s) => (
            <li key={s.id}>
              <Link
                href={`/book/${s.id}?type=${type}`}
                className="block rounded-xl border border-line bg-surface p-4 hover:border-primary active:bg-primary-soft"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-lg font-bold">{s.name}</span>
                  <span className="shrink-0 font-bold text-primary">{formatPrice(s.price)}</span>
                </span>
                <span className="mt-0.5 block text-sm text-ink-muted">施術時間 {s.duration_minutes}分</span>
                {s.description ? <span className="mt-2 block text-[0.95rem]">{s.description}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6">
        <Link href="/" className="text-primary underline">
          ‹ 「はじめての方」「通院中の方」の選択に戻る
        </Link>
      </div>
    </>
  );
}
