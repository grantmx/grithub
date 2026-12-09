"use client"

import Stepper from "../navigation/Stepper";
import Style from "./Bookings.module.scss"
import { Suspense, useContext, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { bookingSettings } from "@/lib/constants";
import { StepperContext } from "../navigation/Stepper/context/StepperContext";
import WorkspaceSelect from "./WorkspaceSelect";
import BookingDetails from "./BookingDetails";
import CustomerDetails from "./CustomerDetails";
import PayDetails from "./PayDetails";


const steps = [
    { name: "Workspace", description: "Choose the space you need"},
    { name: "Booking Details", description: "Your workspace requirements"},
    { name: "Your Details", description: "Tell us about you"},
    { name: "Confirm & Pay", description: "Review booking & settle"},
]


/**
 * Which step to show, from the URL:
 *  - /cowork/book (no ?step) → 1, the workspace cards
 *  - ?step=1&type=<workspace> → 2: older links (and anything still shared) used step 1 for the booking details
 *  - ?step=2 with no workspace in the URL or in state → 1: nothing has been picked yet
 */
function resolveStep(searchParams, globalBook){
    const step = Number(searchParams.get("step")) || 1
    const hasType = Boolean(bookingSettings.workSpaces[searchParams.get("type")])

    if( step === 1 && hasType ) return 2;
    if( step === 2 && !hasType && !globalBook?.data?.workspace ) return 1;

    return Math.min(Math.max(step, 1), steps.length);
}


function Bookings(){
    const router = useRouter()
    const searchParams = useSearchParams()
    const [ globalBook ] = useContext(StepperContext)
    const step = resolveStep(searchParams, globalBook)

    // keep the URL in line with the step shown, so the stepper links and the back button behave
    useEffect(() => {
        const urlStep = searchParams.get("step")

        if( step === 1 && urlStep && urlStep !== "1" ){
            router.replace("/cowork/book")

        }else if( step === 2 && urlStep === "1" ){
            const params = new URLSearchParams(searchParams.toString())
            params.set("step", "2")
            router.replace(`/cowork/book?${params.toString()}`)
        }
    }, [ step, searchParams ])


    return(
        <Suspense>
            <section className="container-xxl d-flex flex-column mb-md-5" id="booking">
                <div className="col-12 d-flex flex-column flex-md-row">
                    <div className="col-12 col-md-8 pe-md-5">
                        <h1 className="display-2">
                            Make a booking
                        </h1>
                    </div>
                </div>

                <hr/>
            </section>

            <div className={Style.block}>
                <Stepper {...{ steps, current: step, path: "/cowork/book" }} />

                {step === 1 && <WorkspaceSelect />}
                {step === 2 && <BookingDetails />}
                {step === 3 && <CustomerDetails />}
                {step === 4 && <PayDetails />}
            </div>
        </Suspense>
    )
}


export default Bookings;
