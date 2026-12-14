import { createStore } from 'vuex'

import game from './modules/game'
import map from './modules/map'
import events from './modules/events'
import editor from './modules/editor'
import frame from './modules/frame'
import save from './modules/save'
import stats from './modules/stats'

export default createStore({
  modules: {
    game,
    map,
    events,
    editor,
    frame,
    save,
    stats
  }
})