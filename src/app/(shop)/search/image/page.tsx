import type { Metadata } from 'next';
import { ImageResults } from './image-results';

export const metadata: Metadata = { title: 'البحث بالصورة', robots: { index: false, follow: true } };

export default function ImageSearchPage() { return <ImageResults />; }
