import Image from "next/image";
import clsx from "clsx";
import ribbon from '@/styles/ribbon.module.scss'
import Style from "../../app/(pages)/page.module.scss";
import { lmsLink } from "@/services/lms/lms.service";


/**
 * A program card for a GRIT Learn (LMS) course: the same card as the
 * hand-written program pods, filled from the LMS course feed.
 * Accredited courses get the red QCTO ribbon, short courses the purple Workforce one.
 */

export default function CourseCard({ course, medium = "programs" }){
    const accredited = course.kind === "accredited"
    const href = lmsLink(course.url, medium)

    return(
        <div className="col-xl-4 col-md-6 col-12 p-3">
            <div className="card shadow-sm position-relative h-100 align-items-center">
                <div className={clsx(ribbon.ribbon_top_right, !accredited && ribbon.ribbon__purple)}>
                    <span>{accredited ? "QCTO" : "Workforce"}</span>
                </div>

                {/* Same destination as the button below, so it is skipped by keyboard and screen readers */}
                <a href={href} className="d-block w-100" tabIndex={-1} aria-hidden="true">
                    {course.coverUrl ? (
                        <Image
                            src={course.coverUrl}
                            width={400}
                            height={225}
                            className={Style.cardTopOverflow}
                            alt={course.coverAlt || ""}
                        />
                    ):(
                        <Image src="/assets/programmer.svg" width={150} height={150} className={Style.cardTopOverflow} alt="" />
                    )}
                </a>

                <div className="card-body d-flex flex-column justify-content-between">
                    <h3 className="card-title fs-4 fw-bold">{course.title}</h3>

                    {course.summary && (
                        <p className="card-text">
                            {accredited && <strong>QCTO Accredited Course: </strong>}
                            {course.summary}
                        </p>
                    )}

                    <div>
                        <p className="d-grid">
                            <a
                                href={href}
                                title={`View the ${course.title} course`}
                                className="btn rounded-pill btn-danger btn-lg"
                            >
                                View course &nbsp;&rsaquo;
                            </a>
                        </p>
                    </div>
                </div>
            </div>
        </div>
    )
}
