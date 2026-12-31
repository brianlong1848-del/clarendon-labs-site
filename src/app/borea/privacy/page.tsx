import type { Metadata } from 'next'
import { LEGAL_STYLE, shell } from '../LegalShell'
import { BOREA_ICONS } from '../copy'

export const metadata: Metadata = {
  title: 'Borea — Privacy Policy',
  description:
    'Where Borea keeps your data, what it sends to its AI providers for macros and coaching, and what is never done with your health data.',
  metadataBase: new URL('https://boreaapp.com'),
  icons: BOREA_ICONS,
  alternates: { canonical: 'https://boreaapp.com/privacy' },
}

const LEDE =
  'Borea has no account and no sign-in. Your log is kept on your iPhone and, if you use iCloud, in your own iCloud. To work out meals and coach you, Borea sends some of it, including body numbers, to an AI provider. This page says what, to whom, and why.'

const BODY = `
<div class="bl-callout">
  <strong>The short version.</strong> There is no account, and we keep no copy of your log on our servers.
  What you log goes to Anthropic&rsquo;s Claude for macros and coaching, along with your weight, steps,
  workouts and body scans when the coach needs them. Some of those numbers come from Apple Health.
  ElevenLabs gets the coach&rsquo;s replies, to speak them. Your data is never sold, never used for
  advertising, and never used to train AI models.
</div>

<h2>1. Who we are</h2>
<p>Borea is made by <strong>Clarendon Labs LLC</strong>, an independent iOS studio in Chicago, Illinois. In this policy &ldquo;we&rdquo; and &ldquo;us&rdquo; mean Clarendon Labs LLC, and &ldquo;the app&rdquo; means Borea for iPhone.</p>

<h2>2. Where your data is kept</h2>
<p>These are kept on your iPhone. If you use iCloud, Apple also syncs them to <strong>your own private iCloud</strong>, so they reach your other devices. We cannot see what is in your iCloud.</p>
<ul>
  <li><strong>Your food log</strong> &mdash; meals, recipes, saved foods, portions, macros, water and sodium.</li>
  <li><strong>Your plans and goals</strong> &mdash; targets, dates and the day-by-day schedule.</li>
  <li><strong>Your body scans</strong> &mdash; the DEXA results you add.</li>
  <li><strong>Your progress photos</strong> &mdash; including the aligned versions used by the transformation player. They are never sent to us or to an AI provider. A photo you attach to a question for the coach is different: that one is sent.</li>
</ul>
<p>Your settings, such as your date of birth, sex, height, activity level and food preferences, are kept on your iPhone. The app uses your date of birth, sex and height there to work out your targets and does not send them. Your activity level and food preferences are sent when section 3 says so.</p>
<p><strong>Apple Health.</strong> With your permission, Borea reads weight, body fat, height, sex, date of birth, steps, active energy and workouts from Apple Health, and writes to it what you allow. We do not keep a copy of your Health data on our servers. Some of these numbers are sent to our AI provider for coaching, as section 3 explains. You can change the permission at any time in the Health app.</p>

<h2>3. What is sent to our AI providers</h2>
<p>Borea asks you to agree to this on its first screen, and sends nothing to an AI provider before you do. Requests go through our server to <strong>Anthropic</strong>, whose Claude models write the answer. Depending on what you do in the app, a request can hold:</p>
<ul>
  <li><strong>When you log food</strong> &mdash; your description or the words of your voice note, your photos of the food, label or menu, recent meals so that &ldquo;the same as yesterday&rdquo; works, and your daily targets.</li>
  <li><strong>When you ask the coach</strong> &mdash; your question, any photo you attach, the conversation so far, a short window of your recent log, your recent weights, what is left of today&rsquo;s targets, your plan, and your food preferences and rules, including foods you avoid and allergies you entered.</li>
  <li><strong>When Borea makes a plan</strong> &mdash; your goal and dates, current weight, activity level, water goal and body scans.</li>
  <li><strong>When Borea reviews your progress or writes your daily brief</strong> &mdash; about two weeks of your log, your weights, average steps, body fat, lean mass, latest body scan, plan, and food preferences and rules.</li>
  <li><strong>When you add or view body scans</strong> &mdash; the scan pictures or PDF you choose to import, the scan results (total, lean, fat and bone mass, body fat and visceral fat), and your average eating and workout totals between scans.</li>
  <li><strong>Food suggestions</strong> &mdash; what is left of today&rsquo;s targets, your goal, and your food preferences and rules.</li>
</ul>
<p>Most of these happen when you tap something. A few happen as you open a screen, so the answer is ready: for example, opening Today can prepare a food suggestion, and opening your scans can prepare a reading of them.</p>
<p><strong>Spoken replies.</strong> When a reply is read aloud in the coach&rsquo;s voice, its text is sent to <strong>ElevenLabs</strong> to make the audio. The text can mention your numbers, because the coach talks about them. Nothing else about you is included.</p>
<p><strong>Turning AI off.</strong> From version 2.0, you can turn off <strong>AI features</strong> at any time in Borea&rsquo;s Settings, under Coach. While the switch is off, nothing is sent to Anthropic or ElevenLabs. You can still log by hand, scan barcodes, search for foods, use saved foods and plans, and see your history. Turning it off does not call back what was sent before; section 6 says how long that is kept.</p>
<p>In versions before 2.0 there is no switch. If you do not want this data sent, do not agree on the first screen. If you have already agreed, update to version 2.0 and turn AI features off, or stop using Borea.</p>

<h2>4. What else leaves your iPhone</h2>
<ul>
  <li><strong>Usage records.</strong> Each AI request carries a random ID that Borea makes when it is installed. We store that ID, or your App Store subscription&rsquo;s transaction ID if you subscribe, with the feature used, the time and the size and cost of the request. We use this to limit costs and prevent abuse. It holds no meal, question, weight or name.</li>
  <li><strong>Subscription checks.</strong> We store the subscription&rsquo;s transaction ID, product and end date, to confirm that it is active.</li>
  <li><strong>Setup steps.</strong> From version 2.0, Borea counts steps such as installing, finishing onboarding, logging a first meal and starting a trial, to see where people get stuck. Nothing is counted, the install included, until you agree on the first screen, and nothing is counted while AI features are off. Each count holds the random ID, the step, the time, the app version and your language and region. No name, no account, no food data.</li>
  <li><strong>Linked body scans.</strong> If we gave you a one-time code to link your DEXA scans, our server holds those scans and sends them to your iPhone, which tells the server the date of your next scan. No AI is used for this, so the AI features switch does not stop it. You can remove the link in the app, under Next scan. If you never entered a code, this does not apply to you.</li>
  <li><strong>Dictation.</strong> Borea uses Apple&rsquo;s speech recognition to turn your voice into text. Apple may process the audio on its servers. We do not receive or keep the recording.</li>
  <li><strong>Barcodes and food search.</strong> The barcode number or the words you search for go to Open Food Facts, a public food database.</li>
  <li><strong>Food pictures.</strong> To find a picture of a food, Borea can look up the food&rsquo;s name on Wikipedia.</li>
  <li><strong>Feedback.</strong> If you send us feedback in the app, we receive your message, your email address if you add one, your iPhone model, iOS and app versions, and language. We keep a scrambled form of your IP address with it, to stop spam.</li>
</ul>
<p>As with any internet request, the service you reach also sees your IP address.</p>

<h2>5. What we never do</h2>
<ul>
  <li>We never use your health or fitness data for advertising or marketing, ours or anyone else&rsquo;s.</li>
  <li>We never sell, rent or broker your data.</li>
  <li>We share your health data only with the providers named here, only to run Borea&rsquo;s features for you, and never with data brokers.</li>
  <li>We never use your data to train AI models, and we do not allow our AI providers to do so.</li>
  <li>We carry no ads, no third-party analytics SDKs, no attribution kits and no social pixels.</li>
  <li>We do not track you across apps or websites, which is why Borea never shows the App Tracking Transparency prompt.</li>
</ul>

<h2>6. The companies that process data for us</h2>
<h3>Anthropic</h3>
<p>Writes Borea&rsquo;s estimates, plans and coaching. Receives what section 3 lists. Anthropic says that it deletes business requests and answers within 30 days, unless the law or the enforcement of its usage policy requires longer.</p>
<h3>ElevenLabs</h3>
<p>Turns the coach&rsquo;s replies into audio. Receives the reply text only.</p>
<h3>Supabase</h3>
<p>Hosts our server. AI requests pass through it, and it stores the records described in section 4. Your log is not stored there, and body scans are only if you linked them, as section 4 explains.</p>
<h3>Vercel</h3>
<p>Hosts our website, which receives the feedback you send from the app.</p>
<h3>Apple</h3>
<p>Handles app distribution, subscriptions, iCloud and crash reporting under Apple&rsquo;s own privacy policy. We receive aggregated sales reports, and crash reports that contain no personal content.</p>

<h2>7. Retention and deletion</h2>
<ul>
  <li><strong>On your iPhone.</strong> Deleting Borea deletes what it keeps there.</li>
  <li><strong>In your iCloud.</strong> If you use iCloud, a copy stays in your account after you delete the app. You can remove it in your iPhone&rsquo;s iCloud storage settings. The same goes for iPhone backups and any backup file you exported.</li>
  <li><strong>In Apple Health.</strong> What Borea wrote there stays until you delete it in the Health app.</li>
  <li><strong>On our server.</strong> We do not keep the content of AI requests as a history or a profile. If a request fails, our technical logs can briefly hold an error message, which may include a short piece of the plan being made. We keep the records in section 4 for as long as we need them for the purposes given there.</li>
</ul>
<p>To ask what we hold or to have it deleted, email us. Our records carry no name, so we may need a detail from you, such as your App Store order, to find them.</p>

<h2>8. Children</h2>
<p>Borea is not directed at children under 13 and we do not knowingly collect personal information from them. Borea is intended for adults managing their own nutrition.</p>

<h2>9. Your rights</h2>
<p>California residents have rights under the CCPA, and residents of the EU and UK have rights under the GDPR, including the right to access, correct, port and delete personal data. Because your log is kept on your iPhone and in your own iCloud, you can exercise most of these directly in the app. For anything else, email us and we will respond within the time the applicable law requires.</p>

<h2>10. Changes</h2>
<p>We will update this page when our practices change, and the date at the top will change with it. We will not reduce your existing privacy protections without telling you in the app first.</p>
<p><strong>What changed in version 1.2.</strong> Version 2.0 of the app adds a switch that turns AI features off, and counts setup steps only after you agree on the first screen. Sections 3 and 4 now say so. Section 4 also describes linked body scans.</p>
<p><strong>What changed in version 1.1.</strong> This version corrects the first one, which said that your log never leaves your iPhone and that no health information is stored in iCloud. It did not list the steps, workouts and body scans that are sent for coaching, or the records in section 4. The way the app handles this data did not change with this update, except for the setup steps, which start with version 2.0.</p>

<h2>11. Contact</h2>
<p>Privacy questions are answered by the engineer who wrote the code.</p>
<p><strong>Email:</strong> <a href="mailto:hello@clarendon.dev">hello@clarendon.dev</a><br/>
<strong>Mail:</strong> Clarendon Labs LLC &middot; 4016 N. Clarendon Ave. &middot; Chicago, IL 60613 &middot; United States</p>
`

export default function BoreaPrivacy() {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: LEGAL_STYLE }} />
      <div dangerouslySetInnerHTML={{ __html: shell('Privacy Policy', 'Version 1.2 · 31 December 2026', LEDE, BODY) }} />
    </>
  )
}
