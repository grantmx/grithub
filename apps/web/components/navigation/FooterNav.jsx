import CookieSettingsLink from "@/thirdparty/ConsentManager/CookieSettingsLink"
import Image from 'next/image';
import Link from 'next/link';
import FooterEmailForm from "../emails/FooterEmailForm";
import CopyrightDate from "./CopyrightDate";
import { Suspense } from 'react';
import clsx from 'clsx';
import Style from './footer.module.scss';


function FooterNav(){
    return(
        <footer className="col-12 d-flex flex-wrap justify-content-center flex-wrap p-4 pb-0 border-top" id="contact">
            <div className="col-md-4 col-12 d-flex p-md-4 pb-4 flex-column">
                <Image 
                    src="/assets/grithub-logo-horz.svg" 
                    width="270" 
                    height={75} 
                    alt="GRIT Hub Logo"
                    className='w-md-100'
                />
                
                <small className="mt-2">Garden Route Innovation &amp; Technology Hub (GRIT Hub) is a registered Non-Profit Company (CIPC: 2021/502703/08), Section 18A Public Benefit Organisation (PBO), QCTO accredited Skills Development Provider (SDP180326090759) and NPO no: 336-458-NPO, catalyzing innovation and technology in the digital economy.</small>
                
                <address className="mt-3 pt-3 border-top lh-sm">
                    <small>
                        Office Suite #2<br/> York Street Blvd. Shopping Center.<br/> George South, George 6529<br/>South Africa<br/>   
                    </small>

                     <a rel='noreferrer' target="_blank" href="https://www.google.com/maps/dir//garden+route+innovation+and+technology+hub/data=!4m6!4m5!1m1!4e2!1m2!1m1!1s0x1dd61bad26029aad:0xe15b07dedb1520bf?sa=X&ved=2ahUKEwicrqbBw9b-AhWYi1wKHToBDNAQ9Rd6BAhMEAU">
                        <small>Get directions &rsaquo;</small>
                    </a>
                </address>
            </div>

            <div className="col-md-3 col-12 p-md-4 pb-4 d-flex justify-content-top flex-column">
                <p className="fw-bold fs-4">About Us.</p>

                <ul className={clsx(Style.aboutNav, "list-unstyled")}>
                    <li>
                        <Link href="/about" title="About GRIT Hub">About</Link>
                    </li>
                    <li>
                        <Link href="/programs" title="Our Programs">Programs</Link>
                    </li>
                    <li>
                        <Link href="/volunteer" title="Volunteer Opportunities">Volunteer</Link>
                    </li>
                    <li>
                        <Link href="/consulting" title="How can we help you">Consulting</Link>
                    </li>
                    <li>
                        <Link href="/newsroom" title="News and Updates">Newsroom</Link>
                    </li>
                    <li>
                        <Link href="/media-kit" title="brand guidelines">Media Kit</Link>
                    </li>
                </ul>

                <p className="fw-bold fs-4">Contact Us.</p>
                
                <a className="px-1 d-flex py-1 align-items-center" href="https://wa.me/270630705752">
                    <Image src="/assets/whatsapp.svg" width={25} height={25} alt="whatsapp us"/>
                    <small className="ms-2">+27 (063) 070 5752</small>
                </a>

                <a className="px-1 d-flex py-1 align-items-center" href="mailto:workforce@grithub.org.za">
                    <Image src="/assets/mail_outline.svg" width={25} height={25} alt="email us"/>
                    <small className="ms-2">workforce@grithub.org.za</small>
                </a>

               
                
            </div>
            
            <div className="col-md-4 col-12 p-md-4 d-flex justify-content-top flex-column align-item-center">
                <p className="fw-bold fs-4">
                    Join Us.
                </p>

                <small className="mb-3 text-muted">Be the first to know when we publish new articles and specialized updates on programming.</small>
                <FooterEmailForm />

                 <div className="d-flex flex-row flex-wrap mt-4">
                    <a className="px-1 d-flex w-50 py-1 align-items-center" href="https://www.facebook.com/grithub.za">
                        <Image src="/assets/facebook-official.svg" width={25} height={25} alt="GRIT Hub on facebook"/>
                        <small className="ms-2">Facebook</small>
                    </a>

                    <a className="px-1 d-flex w-50 py-1 align-items-center" href="https://chat.whatsapp.com/HaNovfJNsWsHm4LhlnoeHS?mode=gi_t">
                        <Image src="/assets/whatsapp-icon.svg" width={25} height={25} alt="GRIT Hub on whatsapp"/>
                        <small className="ms-2">WhatsApp</small>
                    </a>

                    <a className="px-1 d-flex w-50 py-1 align-items-center" href="https://www.linkedin.com/company/garden-route-innovation-and-technology-hub/">
                        <Image src="/assets/linkedin.svg" width={25} height={25} alt="GRIT Hub on linkedin"/>
                        <small className="ms-2">Linkedin</small>
                    </a>

                    <a className="px-1 d-flex w-50 py-1 align-items-center" href="https://www.instagram.com/grithub_za/">
                        <Image src="/assets/instagram.svg" width={25} height={25} alt="GRIT Hub on Instagram"/>
                        <small className="ms-2">Instagram</small>
                    </a>

                    <a className="px-1 d-flex w-50 py-1 align-items-center" href="https://patreon.com/grithub_za">
                        <Image src="/assets/patreon.svg" width={25} height={25} alt="GRIT Hub on Patreon"/>
                        <small className="ms-2">Patreon</small>
                    </a>
                </div>
            </div>
             
            <small className="col-12 px-0 py-5 py-md-4 mb-5 mb-md-0 border-top mt-2 text-center text-muted">
                <Suspense><CopyrightDate /></Suspense> Garden Route Innovation & Technology Hub, NPC (GRIT Hub). All rights reserved.  &nbsp;&nbsp; <Link href="/terms" title="terms of use">Terms</Link> &nbsp;|&nbsp;  <Link href="/privacy" title="privacy policy">Privacy</Link> &nbsp;|&nbsp;  <CookieSettingsLink /> 
            </small>
        </footer>
    )
}


export default FooterNav;
