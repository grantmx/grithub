"use client"

import clsx from "clsx";
import Style from "./Bookings.module.scss"
import { useContext } from "react";
import { useRouter } from "next/navigation";
import { bookingSettings } from "@/lib/constants";
import formatPrice from "@/lib/utils/formatPrice";
import { StepperContext } from "../navigation/Stepper/context/StepperContext";
import { seedBookingData } from "./hooks/useBookingDefaults";

const UNITS = { hourly: "hour", daily: "day", monthly: "month" }


// the rate for the workspace's shortest duration (its first), e.g. { duration: "hourly", value: 99 }
function startingRate(workspace){
    const duration = workspace.duration[0]
    const value = bookingSettings.rates[duration]?.find(rate => rate.id === workspace.id)?.value

    return value === undefined ? null : { duration, value };
}


// step 1: one card per workspace type - picking one seeds the booking and moves on to the booking details
function WorkspaceSelect(){
    const router = useRouter()
    const [ , dispatch ] = useContext(StepperContext)

    function choose(workspace){
        const duration = workspace.duration.includes("daily") ? "daily" : workspace.duration[0]

        dispatch({ type: "setData", data: seedBookingData(workspace, duration) })
        dispatch({ type: "nextStep", data: 2 })

        router.push(`/cowork/book?step=2&type=${workspace.id}&duration=${duration}`)
    }


    return(
        <div className={clsx(Style.form, "col-md-8 col-12")}>
            <h3 className="fs-2 fw-bold lh-1 mb-4">
                What would you like to book?
            </h3>

            <ul className="row g-3 list-unstyled">
                {Object.values(bookingSettings.workSpaces).map(workspace => {
                    const rate = startingRate(workspace)

                    return(
                        <li className="col-md-6" key={workspace.id}>
                            <button type="button" className={Style.workspaceCard} onClick={() => choose(workspace)}>
                                <span className={Style.workspaceTitle}>
                                    {workspace.label}
                                </span>

                                <span className={Style.workspaceDescription}>
                                    {workspace.description}{" "}

                                    {rate && (
                                        <span className={Style.workspacePrice}>
                                            Starting from <strong>{formatPrice(rate.value)}</strong> per {UNITS[rate.duration] ?? rate.duration}.
                                        </span>
                                    )}
                                </span>

                                <span className={clsx(Style.workspaceCta, "btn rounded-pill btn-danger btn-sm px-3")} aria-hidden="true">
                                    Book now
                                </span>
                            </button>
                        </li>
                    )
                })}
            </ul>

            <small className="text-muted">All prices are VAT inclusive.</small>
        </div>
    )
}


export default WorkspaceSelect;
