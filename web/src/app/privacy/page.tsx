import { PrivacyPage, privacyMetadata } from '@/components/privacy-page';

/** The English version: directories of AI connectors and many people who use the MCP server read English. */
export const metadata = privacyMetadata('en');
export default function Privacy() { return <PrivacyPage language="en" />; }
