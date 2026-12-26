import { productFeed } from '@/lib/seo/productFeed';

/** For the Commerce Manager of Facebook and Instagram: https://www.motoservicioayr.com/api/feed/meta */
export const GET = () => productFeed({ yes: 'in stock', no: 'out of stock' });
