import { productFeed } from '@/lib/seo/productFeed';

/** For Google Merchant Center: https://www.motoservicioayr.com/api/feed/google */
export const GET = () => productFeed({ yes: 'in_stock', no: 'out_of_stock' });
