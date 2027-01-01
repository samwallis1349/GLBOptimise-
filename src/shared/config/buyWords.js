import { SALE } from './pricing.js';

/**
 * The words beside every buy button (26 Dec 2026). The page shows them, the server checks and records the same ones,
 * and the confirmation email repeats them, so they can't drift apart. Legal wording: the solicitor checks it before launch.
 */

/** What the buyer ticks, by kind of purchase. Pro has no box: it comes with a refund for the first 14 days. */
export const CONSENT = {
  pass: 'Start my pass as soon as I’ve paid. If I cancel within 14 days, I’ll get a refund for any days I haven’t used.',
  download: 'Make my downloads available as soon as I’ve paid. I understand that I lose my 14-day right to cancel once they’re available.',
  key: 'Give me my licence key as soon as I’ve paid. I understand that I lose my 14-day right to cancel once I have it.',
  factory: 'Start making it as soon as I’ve paid. I understand that I lose my 14-day right to cancel once it has started.',
  run: 'Let me start my run as soon as I’ve paid. I understand that I lose my 14-day right to cancel once the run starts.',
  order: 'Start making my order as soon as I’ve paid. I understand that I lose my 14-day right to cancel once my files are available.',
};

/** The same words in the confirmation email: "On 3 January 2027 you asked us to …". */
export const CONSENT_CONFIRMED = {
  pass: 'you asked us to start your pass straight away. If you cancel within 14 days of buying it, we’ll refund any days you haven’t used',
  download: 'you asked us to make your downloads available straight away, and accepted that you lose your 14-day right to cancel once they’re available',
  key: 'you asked us to give you your licence key straight away, and accepted that you lose your 14-day right to cancel once you have it',
  factory: 'you asked us to start making it straight away, and accepted that you lose your 14-day right to cancel once it has started',
  run: 'you asked to be able to start your run straight away, and accepted that you lose your 14-day right to cancel once the run starts',
  order: 'you asked us to start making your order straight away, and accepted that you lose your 14-day right to cancel once your files are available',
};

/** The model cancellation form, word for word: Consumer Contracts Regulations 2013 (SI 2013/3134), Schedule 3, part B. */
export const CANCEL_FORM = {
  before: 'Complete and return this form only if you wish to cancel.',
  title: 'Model cancellation form',
  lines: [
    'I/We [*] hereby give notice that I/We [*] cancel my/our [*] contract of sale of the following goods [*]/for the supply of the following service [*],',
    'Ordered on [*]/received on [*],',
    'Name of consumer(s),',
    'Address of consumer(s),',
    'Signature of consumer(s) (only if this form is notified on paper),',
    'Date',
    '[*] Delete as appropriate.',
  ],
  after: 'You don’t have to use this form. You can also email us and say you want to cancel.',
};

export const REMIND_DAYS = { month: 7, yearFirst: 30, yearSecond: 7 };

/** One plan's offer: { price, points, consent?, button }. `founderLeft` is how many founder places the server has left. */
export function planOffer(plan, founderLeft = 0) {
  if (plan === 'pass') {
    return { price: `${SALE.pass} in total, once.`, points: ['Unlimited exports and batch in every website tool, for 7 days from payment.', 'It doesn’t renew, so there’s nothing to cancel.'], consent: CONSENT.pass, button: `Pay ${SALE.pass}` };
  }
  const cancel = 'Cancel any time, with no notice: Account → Manage billing.';
  if (plan === 'pro-month') {
    return {
      price: `${SALE.month} today, then ${SALE.month} every month until you cancel.`,
      points: ['Unlimited exports and batch.', `The least you’ll pay is ${SALE.month}.`, cancel, '14 days to change your mind, with a full refund of your first payment.', `We’ll email a reminder about every 6 months, ${REMIND_DAYS.month} days before you’re charged.`],
      button: `Subscribe and pay ${SALE.month}`,
    };
  }
  const founder = founderLeft > 0;
  const price = founder ? SALE.founder : SALE.year;
  return {
    price: `${price} today, then ${price} every year until you cancel. The same as ${founder ? '£4.92' : '£6.58'} a month.`,
    points: [
      'Unlimited exports and batch.',
      ...(founder ? [`Founder price: ${founderLeft} of 50 places left. It stays ${price} while you’re subscribed. If you cancel or have a refund, your place isn’t resold and you can’t get it back.`] : []),
      `The least you’ll pay is ${price}.`,
      cancel,
      '14 days to change your mind, with a full refund of your first payment. You also get 14 days after each renewal, less the days used.',
      `We’ll email you twice before each renewal: ${REMIND_DAYS.yearFirst} days and ${REMIND_DAYS.yearSecond} days before.`,
    ],
    button: `Subscribe and pay ${price}`,
  };
}
