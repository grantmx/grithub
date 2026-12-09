import { useContext, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { bookingSettings } from "@/lib/constants";
import { StepperContext } from "@/components/navigation/Stepper/context/StepperContext";

// a fresh booking for one workspace - also clears anything left from a workspace picked earlier
export function seedBookingData(workspace, duration){
    return {
        workspace: workspace.label,
        guests: "1",
        date: "",
        arrival: "",
        confirmed: false,
        hours: "1",
        duration: workspace.duration.includes(duration) ? duration : workspace.duration[0],
        cost: 0,
        id: workspace.id,
        additional_days: [],
        amenities: {},
        stoep_addon: false,
        catering_requested: false,
        catering_budget: ""
    }
}


// seeds globalBook.data on mount - either from the ?type=/&duration= query params (workspace cards, widget, direct links), or the hot_desk default
export default function useBookingDefaults(){
    const searchParams = useSearchParams()
    const [ globalBook, dispatch ] = useContext(StepperContext)

    useEffect(() => {

        // already have booking data (e.g. navigating back to this step) - don't clobber it
        if( globalBook?.data?.workspace ) return;

        const workspace = bookingSettings?.workSpaces?.[searchParams.get("type")] ?? bookingSettings.workSpaces.hot_desk

        dispatch({
            type: "setData",
            data: seedBookingData(workspace, searchParams.get("duration"))
        })

    }, [ searchParams ])
}
