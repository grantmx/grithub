import Image from "next/image";
import aboutImg from "@/public/assets/about.jpg"

export const metadata = {
    title: "About Us",
    description: "The Garden Route Innovation and Technology Hub (GRIT Hub) is a South African registered non-profit company with a simple mission: To identify untapped potential and refocus it using the power of digital technology.",
    openGraph:{
        title: "About Us",
        description: "The Garden Route Innovation and Technology Hub (GRIT Hub) is a South African registered non-profit company with a simple mission: To identify untapped potential and refocus it using the power of digital technology.",
        url: "https://grithub.org.za/about",
        siteName: "GRIT Hub",
    },
    alternates: {
        canonical: "https://grithub.org.za/about"
    }
}


async function About(){
    return(
        <>
            <section className="container-xxl d-flex py-md-5 p-4 flex-column mb-5">
                <div className="col-12 d-flex flex-md-row flex-column mt-3">
                    <div className="col-12 col-md-7 pe-md-5">
                        <h1 className="display-1">
                            About Us
                        </h1>
                        <p className="lead text-muted fs-3">The Garden Route Innovation and Technology Hub (GRIT Hub) is a South African registered non-profit company (NPC) and a Section 18A Public Benefit Organisation (PBO) with a simple mission: To identify untapped potential and refocus it using the power of digital technology.</p>
                        
                        <p>
                            <a 
                                className="btn rounded-pill rounded-pill btn-danger btn-lg px-4" 
                                href="https://drive.google.com/file/d/12lpAdSXLpsQ7FWGCLnlGjMbSGhWi0doj/view?usp=sharing" 
                                target="_blank" 
                                rel="noopener noreferrer"
                            >
                                Download our official Organizational profile
                            </a>
                        </p>
                        
                        <hr className="my-5"/>

                        <p>We provide workforce training, apprenticeships, tools, and mentorship opportunities to youth, small businesses, and stakeholders to actively engage in the innovation economy.  To achieve this, we believe all it takes is GRIT and determination. </p> 

                        <p>Located in the Western Cape's Garden Route and Klien Karoo region, our fully furnished and modern coworking and meeting space inspires creativity and promotes cluster collaboration. Our space provides a productive, accessible, and secure work environment allowing patrons the opportunity to network with like-minded people.</p>

                        <h2>Our Vision & Mission</h2>

                        <p>To be the premier Garden Route region technology hub and ICT incubator catalyzing small businesses, entrepreneurs, and startups in the innovation economy by connecting citizens in the inner-city, urban, small town and rural communities of our region to new economic opportunities through technological entrepreneurial tools and techniques focusing on inclusive competitive empowerment.</p>

                        <h2>Our Core Values</h2>

                        <p>In working towards our vision and mission, the values that guide us are:</p>

                        <ul>
                            <li>Innovative - nurturing a culture of technological game changers breaking historical glass ceilings.</li>
                            <li>Entrepreneurial - fostering profitable and sustainable high-growth enterprises. </li>
                            <li>Collaborative - sharing knowledge and skills to accelerate growth.</li>
                            <li>Inclusive - all are welcome and encouraged to patriciate.</li>
                            <li>Responsible - promoting high ethical values and interpersonal soft skills.</li>
                            <li>Giving - giving of time, talent, and energy for the upliftment of society through technology.</li>
                        </ul>

                        <h2>Strategy</h2>

                        <p>In alignment with the National Integrated Small Enterprise Development (NISED) Masterplan 2022, our strategy focuses on creating empowerment opportunities through real workforce training, targeted programming, and small business incubation. This includes actively supporting SMMEs in overcoming key barriers to capital, technology, reliable high-speed internet, and software access, while also establishing affordable shared co-working, co-creating, and workshop spaces.</p>
                        <p>This approach is further aligned with the Western Cape Government's economic growth strategy, Growth for Jobs (G4J), adopted by the provincial cabinet in April 2023, which identifies technology, innovation, and entrepreneurship as critical drivers of inclusive economic growth in the Western Cape.</p>
                    </div>

                    <div className="col-12 col-md-5">
                        <Image
                            src={aboutImg}
                            sizes="(max-width: 767px) 100vw, 550px"
                            priority
                            fetchPriority="high"
                            placeholder="blur"
                            style={{ objectFit: "contain", width: "100%", height: "auto" }}
                            alt="GRIT Hub York St. Office"
                        />
                    </div>
                </div> 
            </section>
        </>
    )
}


export default About;