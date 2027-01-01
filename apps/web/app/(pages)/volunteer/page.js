
export const metadata = {
    title: "Volunteer",
    description: "Get real referenceable experience and make a tangible impact by volunteering your time and skills to support our initiatives and community projects.",
    alternates: {
		canonical: "https://grithub.org.za/volunteer"
	}
}

async function VolunteerPage(){
    return(
        <section className="container-fluid d-flex justify-content-center align-items-center flex-column" id="programs-workshops">
            <article className="container-xxl d-flex pt-5 flex-column" id="programs">
                <h1 className="display-2">
                    Volunteer
                </h1>
                <p className="lead text-muted fs-3">
                    Get real referenceable experience and make a tangible impact. Join us in making a difference by volunteering your time and skills to support our initiatives and community projects. 
                </p>
            </article>

        </section>
    )
}

export default VolunteerPage;

