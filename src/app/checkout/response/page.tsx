import { Suspense } from 'react';
import CheckoutHeader from '../CheckoutHeader';
import PaymentResult from './PaymentResult';
import ResponseClient from './response-client';

export default function PaymentResponsePage() {
  return (
    <div className="min-h-dvh bg-white text-slate-900 dark:bg-[#070617] dark:text-slate-100">
      <CheckoutHeader />
      <div className="mx-auto max-w-xl px-4 pb-16 pt-10 sm:pt-14">
        <Suspense fallback={<PaymentResult status={null} code={null} />}>
          <ResponseClient />
        </Suspense>
      </div>
    </div>
  );
}
