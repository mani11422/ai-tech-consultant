import type { Escalation, Screenshot, Source } from '../api/knowledge';

// Canned answers for VITE_USE_MOCKS. Titles, URLs, sections and screenshots are real help
// center articles from the P1A crawl ('Introduction' marks text before an article's first
// heading); answer text paraphrases those articles only.

const articleBase = 'https://support.brilliantdirectories.com/support/solutions/articles';
const attachmentBase =
  'https://s3.amazonaws.com/cdn.freshdesk.com/data/helpdesk/attachments/production';

export interface CannedAnswer {
  keywords: readonly string[];
  answer: string;
  sources: Source[];
  images: Screenshot[];
}

export const cannedAnswers: readonly CannedAnswer[] = [
  {
    keywords: ['cancel', 'subscription', 'stop payment', 'recurring'],
    answer:
      "An admin can end a member's subscription from three places: Finance > Transaction History, or the Subscriptions or Transactions tab of the member's Payment History [1]. In Transaction History, search for the member by name or ID, open the tab that holds the invoice, then hover over Actions on the invoice row and choose End Subscription. The option only appears when the invoice belongs to an active subscription [1].\n\nEnding a subscription stops future payments and cancels its unpaid invoices, but it does not deactivate the member. To remove the listing from the front end, change the member's status as well [1][2].",
    sources: [
      {
        id: 'art_5000567728#transaction-history',
        title: 'How Do I Cancel Payment Subscriptions - Orders',
        url: `${articleBase}/5000567728-how-do-i-cancel-payment-subscriptions-orders`,
        section: 'Transaction History',
        snippet:
          "In the admin area, go to Finance > Transaction History. Search for the member by name or ID, then open the tab that holds the member's invoice: Payments Received, Upcoming Payments, Past Due, Refunded or Stopped.",
        score: 0.86,
      },
      {
        id: 'art_5000567728#intro',
        title: 'How Do I Cancel Payment Subscriptions - Orders',
        url: `${articleBase}/5000567728-how-do-i-cancel-payment-subscriptions-orders`,
        section: 'Introduction',
        snippet:
          "Ending a subscription from the admin dashboard does not deactivate the member's account. To completely remove a member so they no longer appear on the website's front end, the site admin must manually update the member's status.",
        score: 0.74,
      },
    ],
    images: [
      {
        url: `${attachmentBase}/12186415526/original/6ia92V_iAr9stLWFZGKpJ-Igx1mBxwfjjg.png?1791392557`,
        summary:
          'Finance > Transaction History. The "Search User Name or ID #" field is marked 1; the five invoice tabs (Payments Received, Upcoming Payments, Past Due, Refunded, Stopped) are marked 2.',
      },
      {
        url: `${attachmentBase}/12186358465/original/x0KIu3Mkw5nhf779Sj6UtCxpn8jzkX9q1g.png?1791318465`,
        summary:
          'Actions menu open on an invoice row in Transaction History, with End Subscription highlighted.',
      },
    ],
  },
  {
    keywords: [
      'search result',
      'not showing',
      'not appearing',
      'not in search',
      'missing from search',
    ],
    answer:
      'Start by confirming the member is active and on a membership plan that is searchable; an inactive member or one on a non-searchable plan will not appear [1]. If the Require Complete Profiles setting is on, members with incomplete profiles are also hidden from results [1].\n\nIf the member is active and complete, check which kind of search the visitor ran. Location, keyword and category searches each have their own troubleshooting article [1]. For location searches, a search by state, country or region name does not sort results by distance, so a nearby member can appear further down than expected [2].',
    sources: [
      {
        id: 'art_5000660016#overview',
        title: 'Troubleshooting: Member Search Result Issues Overview',
        url: `${articleBase}/5000660016-troubleshooting-member-search-result-issues-overview`,
        section: 'Different Types Of Member Search Issues',
        snippet:
          'The member itself may not be active on the site or may be in a membership plan that is not searchable. Another setting that affects which members display is Require Complete Profiles.',
        score: 0.81,
      },
      {
        id: 'art_5000662041#state-country-region',
        title: 'How Search Result Ordering and Distance Sorting Work',
        url: `${articleBase}/5000662041-how-search-result-ordering-and-distance-sorting-work`,
        section:
          '1 - Searching by State, Country, or Region Does Not Produce Distance-Sorted Results',
        snippet:
          'When a visitor searches using a state, country, province, or county name, for example "Texas" or "United Kingdom", the system does not sort results by distance.',
        score: 0.63,
      },
    ],
    images: [],
  },
  {
    keywords: ['css', 'stylesheet', 'style', 'colour', 'color'],
    answer:
      'Go to Settings > Design Settings, open the Custom CSS / HEAD tab, add the rules to the Additional CSS editor and click Save Changes [1]. Enter the CSS rules only; the site already places this field inside a style block, so no <style> tags are needed [1].\n\nThe editor checks the CSS as it is typed, and the status line should read "CSS looks valid." before saving. A single missing closing brace can break the layout of every page [2]. Deleting the CSS and saving resets the styles to the template defaults, and the removed CSS cannot be recovered [1].',
    sources: [
      {
        id: 'art_5000559709#adding-custom-css',
        title: 'How to Override and Edit Default CSS stylesheets',
        url: `${articleBase}/5000559709-how-to-override-and-edit-default-css-stylesheets`,
        section: 'Adding Custom CSS',
        snippet:
          'Go to Settings >> Design Settings and open the Custom CSS / HEAD tab. Add the custom CSS rules to the Additional CSS editor. Check the status line under the editor. Click Save Changes.',
        score: 0.91,
      },
      {
        id: 'art_5000559709#live-css-checker',
        title: 'How to Override and Edit Default CSS stylesheets',
        url: `${articleBase}/5000559709-how-to-override-and-edit-default-css-stylesheets`,
        section: 'Live CSS Checker',
        snippet:
          "The Additional CSS editor checks the CSS while it is typed. A single missing closing brace can break the layout of every page, because the custom CSS is placed in the same style block as the page's other styles.",
        score: 0.77,
      },
    ],
    images: [
      {
        url: `${attachmentBase}/12186357130/original/1NFdX8I1exwsFDfbF_jFpkWytTJ7X5Da0w.png?1791317381`,
        summary:
          'Design Settings, Custom CSS / HEAD tab. The Additional CSS editor is empty and the status line below it reads "CSS looks valid." in green.',
      },
      {
        url: `${attachmentBase}/12186357131/original/6oV_41TIrh9J8povHKYPKBQ0Z9eV7b_ImQ.png?1791317383`,
        summary:
          'Additional CSS editor with an unclosed rule on line 1 marked in red, and a red error status line; saving is blocked.',
      },
    ],
  },
  {
    keywords: ['wordpress'],
    answer:
      'No. The hosting account that runs the directory is for the directory alone, and no third-party software, including WordPress, can be installed on it [1].\n\nThere are two alternatives. The directory can be shown inside a WordPress site hosted elsewhere, in a folder such as /directory, using a license key from Settings > Domain Manager and the Brilliant Directories plugin for WordPress [2]. Or WordPress can run as a separate site on a subdomain such as blog.yourdomain.com, with its own hosting [3].',
    sources: [
      {
        id: 'art_5000614045#intro',
        title: 'Can I host a Wordpress site on Brilliant Directories?',
        url: `${articleBase}/5000614045-can-i-host-a-wordpress-site-on-brilliant-directories-`,
        section: 'Introduction',
        snippet:
          'No. WordPress cannot be hosted on a Brilliant Directories account. The hosting account that runs the directory is meant for the directory alone, and no third-party software can be installed there.',
        score: 0.94,
      },
      {
        id: 'art_5000614045#inside-wordpress',
        title: 'Can I host a Wordpress site on Brilliant Directories?',
        url: `${articleBase}/5000614045-can-i-host-a-wordpress-site-on-brilliant-directories-`,
        section: 'Show the directory inside an existing WordPress website',
        snippet:
          'In Settings > Domain Manager, choose My WordPress website to get a license key, then enter it in the Brilliant Directories plugin for WordPress.',
        score: 0.82,
      },
      {
        id: 'art_5000614045#subdomain',
        title: 'Can I host a Wordpress site on Brilliant Directories?',
        url: `${articleBase}/5000614045-can-i-host-a-wordpress-site-on-brilliant-directories-`,
        section: 'Run WordPress on a subdomain',
        snippet:
          'WordPress can also run as a separate website on a subdomain of the same domain, such as blog.yourdomain.com.',
        score: 0.7,
      },
    ],
    images: [],
  },
  {
    keywords: ['import', 'csv', 'upload members', 'bulk'],
    answer:
      "Each row needs either name or company (or both), a listing_type of Company or Individual, a two-letter country_code, and profession_name, which is the member's top-level category [1]. Only country_code is strictly required for location, but leaving out zip_code and city prevents accurate geocoding [1].\n\nThe data must be plain text with no formatting or line breaks, and every value has to be in the right column, otherwise the import will not work [2]. Subscription and billing fields are optional, but when importing subscription details both fields must be provided together [1].",
    sources: [
      {
        id: 'art_5000568062#mandatory',
        title: 'Mandatory Fields For Member Imports',
        url: `${articleBase}/5000568062-mandatory-fields-for-member-imports`,
        section: 'Profession Name (profession_name)',
        snippet:
          'Top-level categories associated with each member. This is the minimum required to have members import and display properly.',
        score: 0.84,
      },
      {
        id: 'art_5000558475#overview',
        title: 'How To Import Members Via CSV File',
        url: `${articleBase}/5000558475-how-to-import-members-via-csv-file`,
        section: 'Overview',
        snippet:
          'All of the data entered must be simple, clean text (no formatting, line breaks, or other things that can break a CSV file), and the data must all be in the proper columns in order to import properly.',
        score: 0.72,
      },
    ],
    images: [],
  },
];

export const insufficientAnswer =
  'No help center article answers this with enough confidence. The question has been escalated to a person, who will reply with an answer.';

export const escalationReason =
  'Retrieved articles do not cover this question; no source passed the evidence threshold.';

const hour = 3_600_000;
const day = 24 * hour;

export function seedEscalations(now: number): Escalation[] {
  const at = (msAgo: number) => new Date(now - msAgo).toISOString();
  return [
    {
      id: 'esc_0007',
      question:
        'Where does Brilliant Directories physically store member data, and will they sign a data processing agreement under Indian law?',
      reason: 'No help center article covers data residency or data processing agreements.',
      status: 'open',
      created_at: at(2 * hour),
    },
    {
      id: 'esc_0006',
      question: 'Can a site plan be paused for June to August without losing listings?',
      reason:
        'Retrieved articles cover cancelling member subscriptions, not pausing the site plan.',
      status: 'open',
      created_at: at(5 * hour),
    },
    {
      id: 'esc_0005',
      question: 'Is WhatsApp OTP login on the Brilliant Directories roadmap?',
      reason: 'Roadmap and release dates are not in the help center.',
      status: 'open',
      created_at: at(1 * day + 3 * hour),
    },
    {
      id: 'esc_0004',
      question: 'Which IP ranges should be allowed so Razorpay webhooks stop returning 403?',
      reason: 'Razorpay and server firewall rules are not covered by any article.',
      status: 'open',
      created_at: at(3 * day),
    },
    {
      id: 'esc_0002',
      question: 'Can the built-in email system send a campaign to people who are not members?',
      reason: 'Best source only partly answers the question.',
      status: 'resolved',
      created_at: at(6 * day),
    },
  ];
}
