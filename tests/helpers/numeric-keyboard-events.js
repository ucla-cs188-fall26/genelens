import {act} from 'react';
export async function pressNumeric(field,event,handler=field.props.onKeyDown){
 let prevented=0,stopped=0;const target={};
 await act(async()=>handler?.({target,currentTarget:target,...event,preventDefault(){prevented++;},stopPropagation(){stopped++;}}));
 return {prevented,stopped};
}
