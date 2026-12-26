/** The start of a web order's code is enough to tell it apart; the AR-… ones all start alike and are shown whole. */
export const shownCode = (referenceCode: string) => (referenceCode.startsWith('AR-') ? referenceCode : referenceCode.slice(0, 8).toUpperCase());
