import React from "react";
import GraphicsRecoveryNotice from './GraphicsRecoveryNotice.jsx';

export default class SceneBoundary extends React.Component {
  constructor(p) {
    super(p);
    this.state = { error: false };
  }
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch() { this.props.onFailure?.(); }
  render() {
    return this.state.error ? (
      <div className="scene-fallback">
        3D rendering failed. The 2D sequence browser remains available.
        <GraphicsRecoveryNotice onKeep={this.props.onKeep}/>
        <button onClick={()=>{this.setState({error:false});this.props.onRetry?.();}}>Retry 3D renderer</button>
      </div>
    ) : (
      this.props.children
    );
  }
}
