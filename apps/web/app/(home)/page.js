/* eslint-disable react/no-unescaped-entities */
import Style from './home.module.scss';
import Image, { getImageProps } from 'next/image';
import { StructuredJSON } from '@/components/schema/StructuredJSON';
import MainNav from '../../components/navigation/MainNav';
import FooterNav from '../../components/navigation/FooterNav';
import clsx from 'clsx';
import ribbon from '@/styles/ribbon.module.scss'

import afriLabs from "@/public/assets/partners/afrilabs-member-logo-white.png" 
// import mictseta from "@/public/assets/MICTSETA-LOGO.png"
// import qcto from "@/public/assets/qcto_logo.png"
import georgeBusiness from '@/public/assets/partners/georgebusinesschamberlogo.png'
import mosselBay from "@/public/assets/partners/mosselbay-chamber.png"
// import internship from "@/public/assets/winter-internship-blank.jpg" 
import hero from "@/public/assets/hero.webp" 
import heroMobile from "@/public/assets/hero-mobile.webp"
import Link from 'next/link';
import { getLatestPosts } from "@/services/sanity/sanity.service";
import { getFeaturedLmsCourses, LMS_CATALOGUE_URL } from "@/services/lms/lms.service";
import CourseCard from '@/components/programs/CourseCard';
import NewsroomPod from '@/components/newsroom/NewsroomPod';
import rasberypifoundation from "@/public/assets/partners/rpf-logo-white.svg"
import tedx from "@/public/assets/partners/TEDx_Logo_George-white-horz-2.png"
import grbiz from "@/public/assets/partners/garden-route-business-logo-trans.png"
import rotary from "@/public/assets/partners/rotary-of-george-logo-white.webp"
import elevenlabs from "@/public/assets/partners/elevenlabs-logo-white.svg"
import MuxPlayer from "@mux/mux-player-react";
import coderdojo from "@/public/assets/Code_Club_White_Stacked.png"


export const metadata = {
	alternates: {
		canonical: 'https://grithub.org.za/'
	}
}

export default async function Home(){
    const latest = await getLatestPosts({ start: 0, end: 3 })
    const courses = await getFeaturedLmsCourses(3)

	const heroCommon = {
		alt: "See your future ahead of you",
		sizes: "100vw",
		placeholder: "blur",
		priority: true,
		fetchPriority: "high",
	}

	const { props: desktopHeroProps } = getImageProps({ ...heroCommon, src: hero })
	const { props: mobileHeroProps } = getImageProps({ ...heroCommon, src: heroMobile })

	return(
		<>
			{/* React 19 hoists these into <head> and dedupes them; they replace the
			    automatic preload that next/image's <Image priority> would normally emit,
			    which getImageProps (needed for art direction) doesn't provide on its own. */}
			<link rel="preload" as="image" href={mobileHeroProps.src} imageSrcSet={mobileHeroProps.srcSet} imageSizes={mobileHeroProps.sizes} media="(max-width: 600px)" fetchPriority="high" />
			<link rel="preload" as="image" href={desktopHeroProps.src} imageSrcSet={desktopHeroProps.srcSet} imageSizes={desktopHeroProps.sizes} media="(min-width: 600px)" fetchPriority="high" />

			<main className="container-fluid d-flex p-0 flex-column">
				<section className={Style.heroWrapper}>
					<picture>
						<source srcSet={mobileHeroProps.srcSet} media="(max-width: 600px)" />
						{/* eslint-disable-next-line @next/next/no-img-element -- art-directed fallback via getImageProps, see https://nextjs.org/docs/app/api-reference/components/image#art-direction */}
						<img {...desktopHeroProps} className={Style.heroImg} />
					</picture>

					<div className={Style.hero}>
						<MainNav clear />

						<div className="col-11 col-md-7 ps-md-5 ps-3 ms-md-2 ms-xl-0 mt-md-5"  style={{ flex: ".50 0 auto"}}>
							<p className={Style.heroText}>Learn. Grow. Go.</p>
							<p className={Style.heroSubText}>We are drivers of technology, innovation and entrepreneurship to create an inclusive and competitive digital workforce.</p>
							<p>
								<Link href="/about" className="btn rounded-pill rounded-pill btn-danger btn-lg px-4" title='learn more about grit hub'>
									Learn more
								</Link>
							</p>
						</div>


						<div className={clsx(Style.heroPartners, ["ps-md-5", "ps-3, d-none d-lg-block"])}>
							<p className="text-white w-100 mb-2">
								Our strategic partners:
							</p>

							<div className="col-12 d-flex justify-content-start align-items-center flex-wrap" style={{ gap: "1rem" }}>
								<div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="AfriLabs Hub Member" href="https://www.afrilabs.com/hub/garden-route-innovation-and-technology-hub/" target="_blank" className="d-block" rel="noreferrer">
										<Image
											src={afriLabs}
											alt="AfriLabs"
											width={250}
											className={clsx(Style.whiteLogo)}
											style={{ width: "100%", height: "auto" }}
										/>
									</a>
								</div>

								<div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="tedxgeorge" href="https://tedxgeorge.com" target="_blank" className="d-block" rel="noreferrer">
										<Image
											src={tedx}
											alt="TEDxGeorge"
											className={clsx(Style.partnerLogo, Style.whiteLogo)}
										/>
									</a>
								</div>

								<div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="eleven labs" href="https://elevenlabs.io/impact-program" target="_blank" className="d-block" rel="noreferrer">
										<Image
											src={elevenlabs}
											alt="Eleven Labs"
											className={clsx(Style.partnerLogo, Style.whiteLogo)}
										/>
									</a>
								</div>

								<div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="garden route business" href="https://gardenroutebusiness.co.za" target="_blank" className="d-block" rel="noreferrer">
										<Image
											src={grbiz}
											alt="Garden Route Business Magazine"
											className={clsx(Style.partnerLogo, Style.whiteLogo)}
										/>
									</a>
								</div>



								


								<div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="coder dojo" href="https://zen.coderdojo.com/dojos/za/george-municipality/george-western-cape-garden-route-innovation-and-technology-hub" target="_blank" className="d-block" rel="noreferrer" >
										<Image
											src={coderdojo}
											alt="Coder Dojo"
											className={clsx(Style.partnerLogo)}
										/>
									</a>
								</div>

								

								{/* <div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="QCTO" href="https://www.qcto.org.za" target="_blank" className="d-block" rel="noreferrer">
										<Image 
											src={qcto}
											alt="QCTO" 
											className={clsx(Style.partnerLogo, Style.whiteLogo)}
											priority={true}
											fetchPriority='high'
										/>
									</a>
								</div> */}

								{/* <div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="MICT SETA" href="https://www.mict.org.za" target="_blank" className="d-block" rel="noreferrer">
										<Image 
											src={mictseta}
											alt="MICT SETA" 
											className={clsx(Style.partnerLogo, Style.whiteLogo)}
											priority={true}
											fetchPriority='high'
										/>
									</a>
								</div> */}


								

								<div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="rasberry pi foundation proud supporter" href="https://www.raspberrypi.org/" target="_blank" className="d-block" rel="noreferrer">
										<Image
											src={rasberypifoundation}
											alt="Raspberry Pi Foundation"
											className={clsx(Style.partnerLogo)}
										/>
									</a>
								</div>

								<div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="sevengage proud supporter" href="https://sevengage.com" target="_blank" className="d-block" rel="noreferrer">
										<Image
											src="/assets/partners/sevengage-logo.svg"
											width={250}
											height={75}
											alt="Sevengage, Inc."
											className={Style.partnerLogo}
										/>
									</a>
								</div>
								
								<div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="george business chamber member" href="https://georgechamber.co.za/business-listings/view/380" target="_blank" className="d-block" rel="noreferrer">
										<Image
											src={georgeBusiness}
											alt="George Business Chamber."
											className={Style.partnerLogo}
										/>
									</a>
								</div>


								<div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="rotary clubs of south africa" href="https://www.georgerotaryclub.co.za/" target="_blank" className="d-block" rel="noreferrer" >
										<Image
											src={rotary}
											alt="Rotary Club of George"
											className={clsx(Style.partnerLogo)}
										/>
									</a>
								</div>
								

								<div className="col-2 d-none d-md-flex align-items-center justify-content-center">
									<a title="mossel bay business chamber member" href="https://mosselbaychamber.co.za/" target="_blank" className="d-block" rel="noreferrer">
										<Image
											src={mosselBay}
											alt="Mossel Bay Business Chamber"
											className={Style.partnerLogo}
										/>
									</a>
								</div>

								
							</div>
						</div>
					</div>
				</section>



				{/* <section className='bg-light py-5 mb-5'>
					<div className="col-12 p-4 d-flex justify-content-center flex-column flex-md-row text-center">
						<div className="col-md-6 col-12 p-md-5 py-3 d-flex justify-content-end flex-row">
							<Link href="/programs/internship" title="apply today">
								<Image 
									src={internship.src}
									blurDataURL={internship.blurDataURL}
									width={711} 
									height={400}
									className={Style.adImg}
									alt="grit internship"
									placeholder='blur'
								/>
							</Link>
						</div>

						<div className="col-md-5 col-12 py-md-5 py-3 d-flex justify-content-center flex-column">
							<span className="lead text-muted">GRIT Hub Internships</span>
							<h2 className="fw-bold display-3 mb-3">
								Get hands on industry experience.
							</h2>
							<p className='lead'>Push yourself and get involved in meaningful real enterprise projects at GRIT Hub.  Apply for the GRIT Internship today.</p>
							<p className='text-danger lead'><strong>Summer Internship applications are now open.</strong></p>
							
							<p>
								<Link href="/programs/internship" className="btn rounded-pill rounded-pill btn-danger btn-lg px-4" title='apply today'>
									Learn more & apply &nbsp;&rsaquo;
								</Link>
							</p>
						</div>
					</div>
				</section> */}



				{/* <section className='bg-light py-5 mb-5'>
					<div className="col-12 px-4 d-flex justify-content-center flex-column flex-md-row">

						<div className="col-md-5 col-12 py-md-3 py-3 pe-3 pe-md-3 d-flex justify-content-center flex-column text-center">
							<span className="lead text-muted">GRIT Hub Innovative 2025 Ideas Competition</span>
							<p className="fw-bold display-3 mb-3">
								What is your BIG Innovative Idea?
							</p>
							<p className='lead'>
								Do you have a big idea that you believe can change the world? Enter the 2025 GRIT Hub Innovative Ideas Competition and stand a chance to win a cash prize of R10,000 and mentorship to bring your idea to life.
							</p>
							
							<p>
								<Link href="/programs/incubation/competition" className="btn rounded-pill btn-danger btn-lg px-4" title='apply today'>
									Learn more &nbsp;&rsaquo;
								</Link>
							</p>
						</div>


						<div className="col-md-6 col-12 p-md-5 py-3 d-flex justify-content-end flex-row">
							<Link href="/programs/incubation/competition" title="apply today">
								<Image 
									src="/assets/nmu-idea-compeition-web-2025.jpg" 
									width={711} 
									height={400}
									className={Style.adImg}
									alt="grit internship"
								/>
							</Link>
						</div>

					</div>
				</section> */}




				<section className="container-xxl col-12 d-flex justify-content-center align-items-center p-4 p-md-5 flex-column" id="about">
					<h1 className="display-4 mb-3 text-center">Garden Route Innovation &amp; Technology Hub</h1>

					<div className="text-center col-xl-12 col-12">
						<p className='lead text-muted fs-4'>We provide workforce training, apprenticeships, tools, and mentorship opportunities to individuals, small businesses and startups in the Garden Route, South Africa, and across the continent.<br/>All it takes is <u>GRIT</u> and determination.</p>
						{/* <p>Our duty is to empower community members and small businesses to actively participate in the local supply chain through collaborations with academia, business and government partners using modern technology and innovation.</p> */}
					</div>
				</section>


				
				<section className="container-xxl col-12 d-flex justify-content-center align-items-center p-0 mb-5 flex-column">
					<div className="col-12 d-flex flex-wrap">

						<div className="col-xl-4 col-md-6 col-12 p-2">
							<div className="card shadow-sm h-100">
								<Link href="/cowork" title='coworking spaces'>
									<Image src="/assets/IMG_7441.jpg" width={500} height={333} className={Style.cardTopImg} alt="About our coworking spaces"/>
								</Link>
								<div className="card-body d-flex flex-column">
									<h3 className="card-title fs-4 fw-bold">Coworking</h3>
									<p className="card-text">Modern, sleek and creative spaces fostering collaboration and productivity so that you can work without distraction. <Link href="/cowork" className="text-decoration-underline" title="more about coworking">More &rsaquo;</Link></p>
								</div>
							</div>
						</div>

						<div className="col-xl-4 col-md-6 col-12 p-2">
							<div className="card shadow-sm h-100">
								<Link href="/programs" title="programs">
									<Image src="/assets/ai-grithub-course-2025.jpg" width={500} height={333} className={Style.cardTopImg} alt="Workshops and Programs" />
								</Link>
								<div className="card-body d-flex flex-column">
									<h3 className="card-title fs-4 fw-bold">Real Workforce Training</h3>
									<p className="card-text">Programing and Industry workshops using the latest real-world knowledge from industry experts. <Link href="/programs" className="text-decoration-underline" title="more about programs">More &rsaquo;</Link></p>
								</div>
							</div>
						</div>

						<div className="col-xl-4 col-md-6 col-12 p-2">
							<div className="card shadow-sm h-100">
								<Link href="/incubation" title="smme incubator">
									<Image src="/assets/incubator-thumb.jpg" width={500} height={333} className={Style.cardTopImg} alt="Entrepreneurship Incubation" />
								</Link>
								<div className="card-body d-flex flex-column">
									<h3 className="card-title fs-4 fw-bold">Entrepreneurship Incubation</h3>
									<p className="card-text">Tailored workshops, networking, online learning and hands-on mentorship for accelerating business growth. <Link href="/incubation" className="text-decoration-underline" title="more about incubation">More &rsaquo;</Link></p>
								</div>
							</div>
						</div>

						

						<div className="d-md-flex d-xs-none d-xl-none col-xl-4 col-md-6 col-12 p-md-5 p-4 justify-content-center flex-column align-item-center">
							<h3 className="display-6 fw-bold">We strive for wholistic change at every level of the economy.</h3>
							<p className="lead">Our core values of: Collaboration, Equality, Responsibility, Entrepreneurial Ethic, Innovation and a Giving Spirit not only bind us, but guide us.</p>
						</div>

					</div>
				</section>


{/* 
				<section className="container-xxl col-12 d-flex justify-content-center align-items-center p-0 mb-5 flex-column">
					<h2 className="fw-bold display-5 mt-5 pt-5 mb-0 text-center">
						STEM Education Programs
					</h2>

					<div className="col-12 d-flex flex-wrap">
						<div className="col-xl-4 col-md-6 col-12 p-3">
							<div className="card shadow-sm position-relative h-100 align-items-center">
								<div className={`${ribbon.ribbon_top_right} ${ribbon.ribbon__green}`}><span>STEM</span></div>
								<Image src="/assets/CoderDojo-Logo.svg" width={250} height={150} className={Style.cardTopOverflow} alt="STEM"/>
								<div className="card-body d-flex flex-column justify-content-between">
									<h3 className="card-title fs-4 fw-bold">The CoderDojo</h3>
									<p className="card-text">A Dojo is a free, volunteer-led, community-based computer club for young people. Anyone aged 7 to 17 can visit a Dojo and learn to code, build a website, or create an app or game. Dojos are a space for kids and teens to explore technology in an informal, creative, safe and social environment.</p>
									<p className="d-grid">
										<a href="/programs/dojo" className="btn rounded-pill btn-danger btn-lg" title="more about our coder dojos">
											Learn more
										</a>
									</p>
								</div>
							</div>
						</div>


						<div className="col-xl-4 col-md-6 col-12 p-3">
							<div className="card shadow-sm position-relative h-100 align-items-center">
								<div className={`${ribbon.ribbon_top_right} ${ribbon.ribbon__green}`}><span>STEM</span></div>
								<Image src="/assets/atom.svg" width={150} height={150} className={Style.cardTopOverflow} alt="STEM"/>
								<div className="card-body d-flex flex-column justify-content-between">
									<h3 className="card-title fs-4 fw-bold">Science, Technology, Engineering and Mathematics (STEM)</h3>
									<p className="card-text">We are a partner in science, technology and industrial learning to supplement the inadequate number of teachers skilled to educate in these areas.  We will promote STEM careers, and teach short courses as well as create fun STEM based science events.</p>
									<p className="d-grid">
										<a href="/contact" className="btn rounded-pill btn-danger btn-lg">
											Partner with us  &nbsp;&rsaquo;
										</a>
									</p>
								</div>
							</div>
						</div>

						<div className="col-xl-4 col-md-6 col-12 p-3">
							<div className="card shadow-sm position-relative h-100 align-items-center">
								<div className={`${ribbon.ribbon_top_right} ${ribbon.ribbon__green}`}><span>STEM</span></div>
								<Image src="/assets/lego.svg" width={150} height={150} className={Style.cardTopOverflow} alt="LEGO STEM"/>
								<div className="card-body d-flex flex-column justify-content-between">
									<h3 className="card-title fs-4 fw-bold">FIRST® LEGO® League</h3>
									<p className="card-text">Designed for young innovators aged 4 to 16, FIRST LEGO League offers a progressive pathway that grows with each learner, from playful exploration to real-world problem-solving through coding, engineering, and research. Learners worldwide tackle themed challenges and connect through dynamic local and global events that celebrate creativity, collaboration, and innovation.</p>
									<a className="btn rounded-pill btn-danger btn-lg" href="/newsroom/unearthing-curiosity-grit-hub-at-the-first-lego-league-challenge" target="_blank" rel="noreferrer" title="learn more about first lego league">
										Learn more
									</a>
								</div>
							</div>
						</div>
					</div>
				</section> */}


				<section className="container-xxl col-12 d-flex justify-content-center align-items-center p-0 mb-5 pb-5 flex-column">
					<h2 className="display-5 mt-5 mb-3 text-center">
						Our Impact
					</h2>
					<p className="lead text-muted fs-5 text-center px-5">
						We build skills, enable entrepreneurs, and attract capital to turn opportunity into real economic participation.
					</p>


					<div className="container text-center">
						<div className="row gap-3 p-2">
							<div className={clsx(Style.impactHighlight, "col-md card p-4 shadow-sm d-flex align-items-center justify-content-center flex-column")}>
								<h3 className="card-title display-6 fw-bold">R2.45M+</h3>
								<small className="card-body p-0 text-body-tertiary flex-grow-0">International capital mobilised into the ZA economy last year</small>
							</div>
	
							<div className={clsx(Style.impactHighlight, "col-md card p-4 shadow-sm d-flex align-items-center justify-content-center flex-column")}>
								<h3 className="card-title display-5 fw-bold">120+</h3>
								<small className="card-body p-0 text-body-tertiary flex-grow-0">SMMEs and entrepreneurs supported & trained</small>
							</div>

							<div className={clsx(Style.impactHighlight, "col-md card p-4 shadow-sm d-flex align-items-center justify-content-center flex-column")}>
								<h3 className="card-title display-5 fw-bold">80+</h3>
								<small className="card-body p-0 text-body-tertiary flex-grow-0">Ecosystem stakeholders engaged yearly</small>
							</div>

							{/* <div className="col card">
								<h3 className="card-title">10+</h3>
								<div className="card-body">Enterprise Support Organizations strengthened across the SADC region</div>
							</div> */}

							<div className={clsx(Style.impactHighlight, "col-md card p-4 shadow-sm d-flex align-items-center justify-content-center flex-column")}>
								<h3 className="card-title display-5 fw-bold">5,400+</h3>
								<small className="card-body p-0 text-body-tertiary flex-grow-0">Youth code learning engagements delivered</small>
							</div>

							<div className={clsx(Style.impactHighlight, "col-md card p-4 shadow-sm d-flex align-items-center justify-content-center flex-column")}>
								<h3 className="card-title display-5 fw-bold">440+ </h3>
								<small className="card-body p-0 text-body-tertiary flex-grow-0">Individuals engaged in digital skills development pathways</small>
							</div>

						</div>
					</div>
				</section>




				

				





				{courses.length > 0 && (
				<section className="container-xxl col-12 d-flex justify-content-center align-items-center p-0 mb-5 flex-column">
					<h2 className="display-5 mt-5 mb-3 text-center">
						Up Coming Trainings, Courses & Programs
					</h2>

					<p className="lead text-muted fs-5 text-center mb-5 px-5">
						Identifying untapped inclusive human potential and refocusing it using the power of digital technology.<br/><Link href="/programs" title="browse all our courses">View All Workforce Trainings and Courses &rsaquo;</Link>
					</p>

					<div className="container-xxl col-12 d-flex justify-content-between flex-wrap">
						{courses.map((course) => (
							<CourseCard key={course.id} course={course} medium="home" />
						))}
					</div>
				</section>
				)}






				<section className="container-xxl col-12 d-flex justify-content-center align-items-center p-0 flex-column  mb-5">
					<h2 className="display-5 mt-5 mb-3 text-center">
						<strong>Sandbox:</strong> Built for Learning, Working and Connecting
					</h2>

					<p className="lead text-muted fs-5 text-center mb-4 px-5">
						A flexible training, coworking and event space at the Garden Route Innovation & Technology Hub, we custom designed to move easily from the classroom to collaboration. Designed for +60 people, the Sandbox can adapt for accredited training, workshops, presentations, team sessions, community gatherings and small events.
					</p>

					<Link
						href="/cowork/book?step=2&type=sandbox&duration=daily"
						title="learn more about the Sandbox"
						className="btn rounded-pill btn-danger btn-lg px-5"
					>
						Reserve Now
					</Link>
					
				</section>

				<MuxPlayer 
					loop
					muted
					autoplay
					streamType="on-demand"
					controls={false}
					playbackRate={0.75}
					playbackId="1VOgav1F4KviJnVSdsC9tgSPhZ6azy7oPgIRgJ1eY78"
					style={{ 
						width: "100%", 
						height: "auto",
						aspectRatio: "16/9",
						objectFit: "contain",
						marginBottom: "5rem"
					}}
				/>




				






				<section className="container-xxl col-12 d-flex justify-content-center align-items-center p-0 mb-5 flex-column">
					<h2 className="display-3 mt-5 mb-3 text-center">
						Newsroom
					</h2>

					<p className="lead text-muted fs-5 text-center mb-5 ">
						Stories, Insights, and Opportunities from GRIT Hub's Tech Ecosystem.<br/><a href="/newsroom" title="read all">View all newsroom articles &rsaquo;</a>
					</p>
					
					<div className="col-12 d-flex flex-wrap">
						{latest.map((post) => {
							return(
								<NewsroomPod key={post.slug?.current} {...post} />
							)
						})}
					</div>
				</section>
			</main>


			<FooterNav />

			<script
				type="application/ld+json"
				dangerouslySetInnerHTML={{ __html: StructuredJSON() }}
			/>
		</>
	)
}

