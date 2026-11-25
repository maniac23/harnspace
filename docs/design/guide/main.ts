import { createPinia } from 'pinia'
import { createApp } from 'vue'

import DesignGuide from './DesignGuide/DesignGuide.vue'
import './guide.css'

/**
 * The guide's entry. It is a docs artifact, not the app: no router, no bridge,
 * no main process. Pinia is the one app dependency the ported components need
 * (`Sidebar`, `SidebarBrand`, `SidebarGroup` and `PageHeader` read the rail).
 */
createApp(DesignGuide).use(createPinia()).mount('#guide')
