import Style from "./Privacy.module.scss"

export const metadata = {
    title: "Privacy Policy",
    description: "Read GRIT Hub's Privacy Policy to understand how we collect, use, and protect your personal information when you visit our website and engage with our services.",
    openGraph:{
        title: "Privacy Policy",
        description: "Read GRIT Hub's Privacy Policy to understand how we collect, use, and protect your personal information when you visit our website and engage with our services.",
        url: "https://grithub.org.za/privacy",
        siteName: "GRIT Hub",
    },
    alternates: {
        canonical: "https://grithub.org.za/privacy"
    }
}


async function PrivacyPolicy(){
    return(
            <section className="container-fluid d-flex justify-content-center align-items-center py-5 flex-column" id="programs-workshops">
                <article className="col-12 col-md-8">
                    
                    <h1 className="display-1">Privacy Policy</h1>
                    
                    <p className="lead">This Privacy Policy explains how the Garden Route Innovation & Technology Hub NPC (“GRIT Hub”, “we”, “our”, or “us”) collects, uses, processes, and protects personal information obtained through our website, programmes, services, events, and related activities. By accessing our website or participating in our programmes or services, you acknowledge that you have read this Privacy Policy. Where POPIA requires your consent, for example for special personal information or direct marketing, we ask for it separately and you may withdraw it at any time.</p>

                    <h2 className="display-5 mt-5" id="responsible-party">
                        <a href="#responsible-party" className={Style.headerAnchor}>1. Responsible Party</a>
                    </h2>
                    <p>For the purposes of the Protection of Personal Information Act (POPIA), GRIT Hub is the Responsible Party and is accountable for the collection, processing, and safeguarding of personal information. We determine the purpose and means of processing personal data and are committed to handling such information lawfully, transparently, and securely.</p>
                    <p>Our Information Officer, Marshall Grant, is registered with the Information Regulator (registration number 2026-075583) and is responsible for compliance with POPIA and for dealing with requests and complaints. You can contact them at <a href="mailto:workforce@grithub.org.za">workforce@grithub.org.za</a>.</p>

                    <h2 className="display-5 mt-5" id="information-we-collect">
                        <a href="#information-we-collect" className={Style.headerAnchor}>2. Information We Collect</a>
                    </h2>
                    <p>GRIT Hub may collect personal information directly from you or through your interaction with our services. This may include, but is not limited to, your name, contact details, identification number, educational background, employment history, and communication preferences. We may also collect programme-related information such as attendance records, assessment results, and portfolio submissions. In addition, we collect technical information such as IP addresses, browser type, and website usage data to help improve our digital platforms.</p>

                    <h2 className="display-5 mt-5" id="use-of-personal-information">
                        <a href="#use-of-personal-information" className={Style.headerAnchor}>3. Use of Personal Information</a>
                    </h2>
                    <p>Personal information is collected and used to support GRIT Hub's operations and mission. This includes administering training programmes, processing applications, conducting assessments, facilitating certification processes, and providing ongoing learner and participant support. Information may also be used to communicate with you regarding programme updates, opportunities, and relevant initiatives through email, phone, or messaging platforms such as WhatsApp.</p>
                    <p>We may also use personal information for internal reporting, monitoring, evaluation, and impact measurement, particularly where programmes are funded or supported by external partners. In certain cases, anonymised or aggregated data may be used for research, reporting, or promotional purposes.</p>

                    <h2 className="display-5 mt-5" id="sharing-of-personal-information">
                        <a href="#sharing-of-personal-information" className={Style.headerAnchor}>4. Sharing of Personal Information</a>
                    </h2>
                    <p>GRIT Hub may share personal information with trusted third parties where necessary to deliver programmes and meet compliance obligations. This may include accreditation bodies, training authorities, funding partners, educational institutions, and service providers. Personal information is only shared to the extent required and in accordance with applicable laws. Where a funder or partner needs reporting on a programme, we share only what that report requires and, wherever possible, in aggregated or de-identified form.</p>
                    <p>GRIT Hub does not sell personal information. Any sharing of data is done responsibly and with appropriate safeguards in place.</p>

                    <h2 className="display-5 mt-5" id="event-and-kiosk-check-in">
                        <a href="#event-and-kiosk-check-in" className={Style.headerAnchor}>5. Event & Kiosk Check-in</a>
                    </h2>
                    <p>When you check in at a GRIT Hub event, workshop or our Hub, we collect your name, phone number, email address, company or organisation, and, where the event asks for them, your photograph, your signature, your answers to event questions, and any documents you sign (for example a consent form or non-disclosure agreement). We use this to check you in, keep our premises secure, keep a record of attendance, and report to funders and partners on our programmes. Signed copies of documents are stored securely and, where you gave us your email address, emailed to you.</p>
                    <p>Your name, phone number and email address are needed to check you in. Everything else we ask for is either optional or specific to the event, and the check-in screen will tell you when something is required. If you choose not to give required information we may not be able to check you in or register you for that event.</p>
                    <p>Check-in records are kept for 12 months after the event, unless the law or a funding agreement requires us to keep them longer, and are then deleted or de-identified. Records of programme participation, assessment and certification are kept for the longer periods described in the Data Retention section below.</p>

                    <h2 className="display-5 mt-5" id="special-personal-information">
                        <a href="#special-personal-information" className={Style.headerAnchor}>6. Special Personal Information (Youth Programmes)</a>
                    </h2>
                    <p>Some youth programmes, such as those for young people not in employment, education or training (NEET), ask for your identity number, date of birth, gender, race, whether you have a disability, and your highest qualification. Race and disability information is “special personal information” under POPIA. We collect it only with your explicit consent, and only for funder, B-BBEE and programme reporting. You may choose “Prefer not to say” for race and for disability, and doing so will not affect your participation.</p>
                    <p>Your identity number is used to recognise you across events so that you only need to give your details once. It is never shown on public check-in screens.</p>

                    <h2 className="display-5 mt-5" id="children">
                        <a href="#children" className={Style.headerAnchor}>7. Children and Under-18s</a>
                    </h2>
                    <p>If you are under 18, a parent or guardian must consent to us processing your personal information on your behalf. At youth events we ask for the parent or guardian’s name and consent before we register you.</p>

                    <h2 className="display-5 mt-5" id="service-providers-and-cross-border-transfers">
                        <a href="#service-providers-and-cross-border-transfers" className={Style.headerAnchor}>8. Service Providers & Cross-Border Transfers</a>
                    </h2>
                    <p>We use trusted service providers, known as operators under POPIA, to store and process information on our behalf. For event and kiosk check-in these include Airtable (records), Vercel (hosting and file storage), Neon (database), Redis (temporary check-in links) and Resend (email). Their servers are outside South Africa, mainly in the United States and Singapore.</p>
                    <p>We only use operators that are bound by data processing agreements requiring an adequate level of protection, as POPIA section 72 requires, and we use encryption in transit. Where we ask for your consent at check-in, that consent also covers this storage outside South Africa. We do not sell your personal information or share it for anyone else’s marketing.</p>

                    <h2 className="display-5 mt-5" id="news-and-event-updates">
                        <a href="#news-and-event-updates" className={Style.headerAnchor}>9. News & Event Updates (Marketing)</a>
                    </h2>
                    <p>We send news and event updates only to people who have opted in, for example by ticking the optional “receive news and event updates” box at check-in. Opting in is never required to attend an event or use our services. You can unsubscribe at any time by using the link in our messages or by emailing workforce@grithub.org.za. Leaving the box unticked at a later check-in does not by itself withdraw an earlier opt-in; to withdraw it, contact us.</p>


                    <h2 className="display-5 mt-5" id="communication-and-messaging-platforms">
                        <a href="#communication-and-messaging-platforms" className={Style.headerAnchor}>10. Communication & Messaging Platforms</a>
                    </h2>
                    <p>GRIT Hub uses a range of communication channels, including email, phone, and third-party messaging platforms such as WhatsApp, to coordinate programmes and engage with participants. By participating in our programmes, you consent to being contacted through these channels. While we take reasonable steps to protect your information, communications conducted via third-party platforms are subject to their own privacy and security practices, which are outside of GRIT Hub’s control.</p>

                    <h2 className="display-5 mt-5" id="cookies-and-website-usage">
                        <a href="#cookies-and-website-usage" className={Style.headerAnchor}>11. Cookies & Website Usage</a>
                    </h2>
                    <p>Our website may use cookies and similar technologies to enhance user experience, analyse site usage, and improve performance. This includes the collection of information such as IP address, pages visited, and time spent on the site. You may adjust your browser settings to refuse cookies; however, this may affect the functionality of certain features of the website.</p>
                    <p>If you allow it in the cookie banner, we use Google Analytics to measure visits, sign-ups and purchases on this website and on learn.grithub.org.za, and Google Ads to measure our advertising and show it to you again. Google receives information such as cookie identifiers, your IP address, the pages you visit and what you buy, and may process it outside South Africa. Google Tag Manager is used only if you allow both analytics and marketing cookies. You can change your choice at any time using &ldquo;Cookie settings&rdquo; or by clearing your browser&rsquo;s cookies.</p>

                    <h2 className="display-5 mt-5" id="online-payments-and-donations">
                        <a href="#online-payments-and-donations" className={Style.headerAnchor}>12. Online Payments & Donations</a>
                    </h2>
                    <p>Where payments or donations are made through our website, relevant personal and transaction information is collected to process the transaction. Payment details, including credit card information, are handled securely through trusted third-party PCI-compliant payment processors.</p>
                    <p>As a registered Public Benefit Organisation, GRIT Hub may collect donor information for the purposes of processing donations, issuing receipts, and reporting on the use of funds. Donor information is handled with care and is not used for unrelated marketing purposes without consent.</p>

                    <h2 className="display-5 mt-5" id="data-retention">
                        <a href="#data-retention" className={Style.headerAnchor}>13. Data Retention</a>
                    </h2>
                    <p>GRIT Hub retains personal information only for as long as necessary to fulfil the purposes for which it was collected. Event and kiosk check-in records are kept for 12 months after the event. This includes retaining certain records for compliance with legal, regulatory, and accreditation requirements. Programme-related records, including assessment and certification data, may be retained for extended periods as required by applicable standards.</p>

                    <h2 className="display-5 mt-5" id="your-rights">
                        <a href="#your-rights" className={Style.headerAnchor}>14. Your Rights</a>
                    </h2>
                    <p>In accordance with the Protection of Personal Information Act, you have the right to request access to the personal information we hold about you, request corrections to inaccurate or incomplete information, and request deletion where appropriate. You may also object to the processing of your personal information, withdraw a consent you have given, and object to direct marketing at any time. Withdrawing consent does not affect processing that took place before you withdrew it, or processing we are required by law to continue.</p>
                    <p>Requests can be made to our Information Officer using the contact details below. We will respond within a reasonable time and may need to confirm your identity first.</p>
                    <p>If you believe we have not handled your personal information lawfully, you may lodge a complaint with the Information Regulator (South Africa) using its <a href="https://eservices.inforegulator.org.za/complaints/popia/complaint.aspx" target="_blank" rel="noopener noreferrer">online POPIA complaint form</a>. We would appreciate the chance to resolve it with you first.</p>

                    <h2 className="display-5 mt-5" id="security">
                        <a href="#security" className={Style.headerAnchor}>15. Security</a>
                    </h2>
                    <p>GRIT Hub takes reasonable technical and organisational measures to protect personal information against loss, misuse, unauthorised access, or disclosure. These include encryption in transit, access controls, and using only operators that are bound to keep information secure. No method of transmission over the internet or electronic storage is completely secure, but we will act on any suspected security compromise promptly. If personal information is accessed or acquired without authorisation, we will notify the Information Regulator and the people affected as POPIA requires.</p>

                    <h2 className="display-5 mt-5" id="third-party-websites-and-services">
                        <a href="#third-party-websites-and-services" className={Style.headerAnchor}>16. Third-Party Websites & Services</a>
                    </h2>
                    <p>Our website and programmes may include links to third-party websites or services. GRIT Hub is not responsible for the privacy practices or content of such external platforms. Users are encouraged to review the privacy policies of any third-party services they engage with.</p>

                    <h2 className="display-5 mt-5" id="updates-to-this-policy">
                        <a href="#updates-to-this-policy" className={Style.headerAnchor}>17. Updates to This Policy</a>
                    </h2>
                    <p>GRIT Hub reserves the right to update or modify this Privacy Policy from time to time. Any changes will be effective upon posting on our website. Continued use of our services constitutes acceptance of the updated policy.</p>

                    <h2 className="display-5 mt-5" id="contact-information">
                        <a href="#contact-information" className={Style.headerAnchor}>18. Contact Information</a>
                    </h2>
                    <ul>
                        <li>CIPC Registration Number is: 2021/502703/08</li>
                        <li>Tax Exempt Reference Number is: 930089024</li>
                        <li>Skills Development Provider Number is: SDP180326090759</li>
                        <li>Registered Address is: Office Suite #2 & #4, York Street Boulevard Shopping Center, George 6529</li>
                        <li>Website is: <a href="https://grithub.org.za">https://grithub.org.za</a></li>
                        <li>Email is: <a href="mailto:workforce@grithub.org.za">workforce@grithub.org.za</a></li>
                    </ul>

                    <p className="mt-5"><em>These Privacy Policy terms are effective as of January 1, 2026. Last updated December 2026 (version 2026-12). The version of the notice shown at check-in matches this version.</em></p>

                </article>             
            </section>
    )
}


export default PrivacyPolicy