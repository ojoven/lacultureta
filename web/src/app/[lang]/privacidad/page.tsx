import { PrivacyPage, privacyMetadata } from '@/components/privacy-page';
import type { Language } from '@/lib/types';

type Props = { params: Promise<{ lang: Language }> };
/** The language layout already refuses any language other than es and eu. */
export async function generateMetadata({ params }: Props) { return privacyMetadata((await params).lang); }
export default async function Privacy({ params }: Props) { return <PrivacyPage language={(await params).lang} />; }
