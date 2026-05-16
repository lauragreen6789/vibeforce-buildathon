import { LightningElement, wire, track } from 'lwc';
import getRoutedLeads from '@salesforce/apex/LeadRoutingController.getRoutedLeads';
import refreshLeads from '@salesforce/apex/LeadRoutingController.refreshLeads';

const COLUMNS = [
    { label: 'Name', fieldName: 'Name', type: 'text' },
    { label: 'Company', fieldName: 'Company', type: 'text' },
    { label: 'Region', fieldName: 'Routing_Region__c', type: 'text' },
    { label: 'Status', fieldName: 'Routing_Status__c', type: 'text' },
    { label: 'Phone', fieldName: 'Phone', type: 'phone' }
];

export default class LeadRoutingPanel extends LightningElement {
    columns = COLUMNS;
    @track leads = [];
    @track error;
    loading = false;

    @wire(getRoutedLeads)
    wiredLeads({ data, error }) {
        if (data) {
            this.leads = data;
            this.error = undefined;
        } else if (error) {
            this.error = error;
            this.leads = [];
        }
    }

    get hasLeads() {
        return this.leads && this.leads.length > 0;
    }

    get isEmpty() {
        return !this.loading && !this.error && !this.hasLeads;
    }

    get errorMessage() {
        if (!this.error) {
            return '';
        }
        return (
            this.error.body?.message ||
            this.error.message ||
            'Unable to load routed leads.'
        );
    }

    handleRefresh() {
        this.loading = true;
        this.error = undefined;
        refreshLeads()
            .then((data) => {
                this.leads = data;
                this.error = undefined;
            })
            .catch((err) => {
                this.error = err;
                this.leads = [];
            })
            .finally(() => {
                this.loading = false;
            });
    }
}
