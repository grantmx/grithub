import Image from "next/image";
import clsx from "clsx";
import Style from "./consulting.module.scss";

const halfWidth = "(min-width: 992px) 50vw, 100vw";
const quarterWidth = "(min-width: 992px) 25vw, (min-width: 576px) 50vw, 100vw";

function WorkSection(){
    return(
        <div className={Style.work}>
            <header className={Style.sectionHeader}>
                <h2 className={Style.sectionHeading}>work.</h2>
                <p className={Style.lead}>
                    GRIT Hub's digital agency and Sevengage, our US-based partner agency, have been connected from the beginning. We share the same leadership, the same approach and the same standards. When you work with GRIT Hub, you get the expertise behind the projects below, backed by a talented team here in South Africa.
                </p>
                <picture>
                    <source media="(max-width: 700px)" srcSet="/assets/consulting/worked-brands-400.png" width={400} height={400} />
                    <img
                        src="/assets/consulting/worked-brands.png"
                        width={1314}
                        height={79}
                        className={Style.brands}
                        alt="Brands Sevengage has worked with, including Coca-Cola, The Home Depot, WC Bradley Co, Saber, Leadercast, Drum Channel, Roam and Streaming Faith"
                    />
                </picture>
            </header>

            <div className={Style.workGrid}>
                <article className={Style.saber}>
                    <Image src="/assets/consulting/saber-grills.jpg" alt="" fill sizes={halfWidth} className={Style.cover} />
                    <div className={Style.saberContent}>
                        <h3 className={Style.workHeading}>Saber&reg; Grills</h3>
                        <p className={Style.workDesc}>Saber&reg; Grills, a premium grill company that creates grills for discerning consumers who want an exceptional outdoor cooking experience, was looking to refresh their online business with a look that reflected their brand.</p>
                        <p className={Style.workDesc}>Sevengage&apos;s partnership with Saber&reg; resulted in a major transformation of their online presence as well as dealer resources meant to ease selling and delivery to customers.</p>
                    </div>
                </article>

                <div className={Style.workColumn}>
                    <article className={Style.workRow}>
                        <div className={Style.workText}>
                            <h3 className={Style.workHeading}>Leadercast&trade;</h3>
                            <p className={Style.workDesc}>Leadercast&trade;, a globally recognized one-day event that features dynamic leaders, was looking for a secure way to connect its tens of thousands of viewers all over the world.</p>
                            <p className={Style.workDesc}>With this in mind, Sevengage delivered various TV and web applications tied to a feature rich unique registration system that served as a gateway for +100,000 viewers across 4 continents to watch the live streamed one-day event.</p>
                        </div>
                        <div className={clsx(Style.workImage, Style.arrowLeft)}>
                            <Image src="/assets/consulting/leadercast.jpg" alt="" fill sizes={quarterWidth} className={clsx(Style.cover, Style.coverBottom)} />
                        </div>
                    </article>

                    <article className={Style.workRow}>
                        <div className={Style.workText}>
                            <h3 className={Style.workHeading}>Drum Channel</h3>
                            <p className={Style.workDesc}>DrumChannel.com, subsidiary training platform of the world-renowned DW&reg; Drums, had outgrown their old platform and wanted to expand their course and product offering.</p>
                            <p className={Style.workDesc}>Drum Channel partnered with Sevengage to not only upgrade their platform, but also to partner in developing a new online training system making them the new industry leader.</p>
                        </div>
                        {/* Comes after the text in the markup; CSS puts it on the left on wider screens */}
                        <div className={clsx(Style.workImage, Style.arrowRight)}>
                            <Image src="/assets/consulting/drum-channel.jpg" alt="" fill sizes={quarterWidth} className={Style.cover} />
                        </div>
                    </article>
                </div>
            </div>
        </div>
    )
}

export default WorkSection;
