import { Resend } from "resend"


export default class ResendService{
    constructor({ to, subject, html, replyTo }){
        this.resend = new Resend(process.env.resend_api_key);

        this.options = {
            from: process.env.server_email,
            to,
            subject,
            html,
            ...(replyTo ? { replyTo } : {})
        }
    }

    // Resend's SDK resolves with { data, error } instead of throwing when a send is rejected
    // (bad API key, unverified sender domain, invalid recipient...), so surface that as an error
    // or callers' .catch() handlers never see the failure.
    async send(){
        const { data, error } = await this.resend.emails.send(this.options);

        if( error ){
            throw new Error(`Resend failed to send "${this.options.subject}": ${error.name ?? ""} ${error.message ?? JSON.stringify(error)}`.trim());
        }

        return data;
    }
}
