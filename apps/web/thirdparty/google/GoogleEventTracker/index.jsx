"use client"

import * as gtag from "../gtag"
import { useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import Script from 'next/script'
import { useConsentManager } from '@c15t/nextjs/client'

const ADS_IDS = ['AW-11196953099', 'AW-18663928613']
const GTM_ID = 'GTM-PRVBFD65'

/** gtag.js only reads real `arguments` objects, so this can't be an arrow function. */
function defineGtag() {
    window.dataLayer = window.dataLayer || []
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments) }
}

/**
 * Google tags, by consent category: Analytics needs "measurement", Ads needs
 * "marketing", and Tag Manager (which may hold both kinds) needs both.
 */
export default function GoogleEventTracker(){
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const { consents } = useConsentManager()
    const analytics = Boolean(consents.measurement)
    const marketing = Boolean(consents.marketing)

    useEffect(() => {
        // Google's opt-out switch, for consent withdrawn after the tag loaded.
        window[`ga-disable-${gtag.GA_TRACKING_ID}`] = !analytics
        if (!analytics && !marketing && !window.gtag) return

        const first = !window.gtag
        defineGtag()
        const value = (granted) => (granted ? 'granted' : 'denied')
        window.gtag('consent', first ? 'default' : 'update', {
            analytics_storage: value(analytics),
            ad_storage: value(marketing),
            ad_user_data: value(marketing),
            ad_personalization: value(marketing),
        })
        if (first) window.gtag('js', new Date())
    }, [analytics, marketing])

    useEffect(() => {
        if (analytics) gtag.pageview(`${pathname}?${searchParams}`)
    }, [analytics, pathname, searchParams])

    useEffect(() => {
        if (marketing) ADS_IDS.forEach((id) => window.gtag('config', id))
    }, [marketing])

    return(
        <>
            {(analytics || marketing) && (
                <Script
                    id="gtag-js"
                    strategy="afterInteractive"
                    src={`https://www.googletagmanager.com/gtag/js?id=${analytics ? gtag.GA_TRACKING_ID : ADS_IDS[0]}`}
                />
            )}

            {analytics && marketing && (
                <Script id="google_tag_manager" strategy='afterInteractive'>
                    {`
                        (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
                        new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
                        j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
                        'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
                        })(window,document,'script','dataLayer','${GTM_ID}');
                    `}
                </Script>
            )}
        </>
    )
}
